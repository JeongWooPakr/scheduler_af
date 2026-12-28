// 등원 확인 서버 함수 (Supabase Edge Function)
//
// 하는 일
// 1. Awesome Manager에 로그인해서 좌석 상태(입실/퇴실/외출)를 가져옵니다.
// 2. Supabase 시간표로 "지금 학원에 있어야 하는 관리형 학생"을 분 단위로 계산합니다.
// 3. 둘을 비교해서 미등원 / 외출 / 등원 명단을 돌려줍니다. (record: true면 기록도 남깁니다)
//
// 필요한 Secrets (대시보드 > Edge Functions > Secrets)
//   AF_LOGIN_ID, AF_LOGIN_PASS  : Awesome Manager 계정
//   CRON_SECRET                 : 자동 실행(cron)용 임의 문자열
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 자동으로 넣어 줍니다.
//
// 호출 예시 (body, 모두 선택)
//   { "action": "check", "time": "09:05", "slot": "morning", "record": true }
//   { "action": "seats" }   // 좌석 원본 (학생 정보 가져오기용)
//   { "action": "layout" }  // 좌석 배치도 (좌석 위치, 방, 벽)
//   { "action": "board" }   // 오늘 등원 현황판: 학생마다 09:10/13:40/19:10/지금 결과 (기록 안 남김)

import { createClient } from "npm:@supabase/supabase-js@2";

const AF_BASE = "https://awesomefactory.kr";
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
// 하루 세 번 확인하는 시각 (등원 확인 탭 버튼과 같음)
const BOARD_TIMES: Record<string, string> = { morning: "09:10", lunch: "13:40", dinner: "19:10" };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Seat = {
  seatNo: number;
  name: string;
  school: string;
  grade: string;
  state: string; // 입실 / 퇴실 / 외출 / ""
  room: string;
  x: number;
  y: number;
};

type Box = { no?: string; x: number; y: number; w: number; h: number; name?: string };
type Layout = { rooms: Box[]; walls: Box[]; etc: Box[] };
let lastLayout: Layout = { rooms: [], walls: [], etc: [] };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ---------- Awesome Manager ----------

class CookieJar {
  private cookies = new Map<string, string>();
  store(res: Response) {
    const setCookies = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const idx = pair.indexOf("=");
      if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
    }
  }
  header() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

async function afFetch(jar: CookieJar, path: string, init: RequestInit = {}) {
  const res = await fetch(`${AF_BASE}${path}`, {
    ...init,
    redirect: "manual",
    headers: { ...(init.headers || {}), Cookie: jar.header(), "User-Agent": "Mozilla/5.0" },
  });
  jar.store(res);
  return res;
}

// 같은 순간에 여러 화면이 함수를 부르면(등원 확인 탭은 한 번에 두 번 부름) 어썸 매니저 로그인·좌석 조회를 한 번만 하고 결과를 나눠 씁니다.
// 조회가 끝나면 바로 비우므로, 다음 호출은 항상 새로 조회합니다.
let seatsInFlight: Promise<Seat[]> | null = null;
function fetchSeatsShared(): Promise<Seat[]> {
  if (!seatsInFlight) {
    seatsInFlight = fetchSeats().finally(() => {
      seatsInFlight = null;
    });
  }
  return seatsInFlight;
}

async function fetchSeats(): Promise<Seat[]> {
  const id = Deno.env.get("AF_LOGIN_ID");
  const pass = Deno.env.get("AF_LOGIN_PASS");
  if (!id || !pass) throw new Error("AF_LOGIN_ID / AF_LOGIN_PASS Secrets가 설정되지 않았습니다.");

  const jar = new CookieJar();

  // 1) 로그인 페이지에서 세션 쿠키와 숨은 값(act, 자동로그인 옵션)을 받습니다.
  const loginPage = await (await afFetch(jar, "/bbs3/login/login.php")).text();
  // 예: <input type=hidden name=act value=ok>  (따옴표 없는 값도 처리)
  const act = loginPage.match(/<input[^>]*name=["']?act["']?[^>]*value=["']?([^"'\s>]+)/i)?.[1] ?? "ok";
  const autoOption = loginPage.match(/<select[^>]*name=["']?login_auto["']?[\s\S]*?<option[^>]*value=["']([^"']*)["']/i)?.[1] ?? "";

  // 2) 로그인
  const form = new URLSearchParams({ act, login_auto: autoOption, login_id: id, login_pass: pass });
  const loginRes = await afFetch(jar, "/bbs3/login/login.php", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  await loginRes.text();

  // 3) 좌석 정보
  const seatRes = await afFetch(jar, "/manager/json_seat.php", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest" },
    body: "mode=load",
  });
  const text = await seatRes.text();
  let data: {
    seat_info?: Record<string, string | null>[];
    rooms_info?: Record<string, string | null>[];
    walls_info?: Record<string, string | null>[];
    etc_info?: Record<string, string | null>[];
  };
  try {
    data = JSON.parse(text);
  } catch {
    console.log("AF seat response", seatRes.status, "login status", loginRes.status, "len", text.length);
    throw new Error("Awesome Manager 로그인 또는 좌석 조회에 실패했습니다. 아이디/비밀번호를 확인해 주세요.");
  }

  const box = (list: Record<string, string | null>[] | undefined, p: string) =>
    (list || []).map((b) => ({
      no: p === "room" ? String(b.room_no || "") : undefined,
      x: Number(b[`${p}_x`]) || 0,
      y: Number(b[`${p}_y`]) || 0,
      w: Number(b[`${p}_w`]) || 0,
      h: Number(b[`${p}_h`]) || 0,
      name: p === "etc" ? b.etc_name || "" : undefined,
    }));
  lastLayout = { rooms: box(data.rooms_info, "room"), walls: box(data.walls_info, "walls"), etc: box(data.etc_info, "etc") };

  return (data.seat_info || []).map((s) => ({
    seatNo: Number(s.seat_no),
    name: (s.s_name || s.fs_name || "").trim(),
    school: (s.s_school || s.fs_school || "").trim(),
    grade: (s.s_grade || s.fs_grade || "").trim(),
    state: (s.seat_state || s.fstate || "").trim(),
    room: s.seat_room || "",
    x: Number(s.seat_x) || 0,
    y: Number(s.seat_y) || 0,
  }));
}

// ---------- 이름 ↔ 좌석 ----------
// 동명이인 이름 규칙: "이민재(50)" = 50번 좌석에 앉는 이민재.
// 같은 규칙이 src/lib/studentName.js 에도 있습니다 (시험은 그쪽에). 고칠 때 같이 고치세요.

const nameKey = (name: string) => (name || "").replace(/\s+/g, "");
const baseName = (name: string) => nameKey(name).replace(/\(\d+\)$/, "");
const seatTag = (name: string) => {
  const m = nameKey(name).match(/\((\d+)\)$/);
  return m ? Number(m[1]) : null;
};

function makeSeatFinder(seats: Seat[], allNames: string[]) {
  const named = seats.filter((s) => s.name);
  const reserved = new Set(allNames.filter((n) => seatTag(n)).map((n) => `${baseName(n)}|${seatTag(n)}`));
  return (name: string, seatNo: number | null): Seat | undefined => {
    if (!nameKey(name)) return undefined;
    const base = baseName(name);
    const tag = seatTag(name);
    const mine = named.filter((s) => {
      if (baseName(s.name) !== base) return false;
      const afTag = seatTag(s.name);
      if (tag) return afTag === null || afTag === tag;
      return afTag === null && !reserved.has(`${base}|${s.seatNo}`);
    });
    const at = (no: number | null) => (no ? mine.find((s) => s.seatNo === Number(no)) : undefined);
    const exact = at(seatNo) || at(tag);
    if (exact) return exact;
    const moved = tag ? mine.filter((s) => seatTag(s.name) === tag) : mine;
    return moved.length === 1 ? moved[0] : undefined;
  };
}

// ---------- 시간 ----------

function nowKst() {
  const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return {
    date: d.toISOString().slice(0, 10),
    day: DAYS[d.getUTCDay()],
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

function toMinutes(t: string | null | undefined) {
  if (!t) return 0;
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  return h * 60 + (m || 0);
}

function toHHMM(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

// ---------- 메인 ----------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // 권한: cron 비밀값이 맞거나, 로그인한 관리자여야 합니다.
    const cronSecret = Deno.env.get("CRON_SECRET");
    const isCron = !!cronSecret && req.headers.get("x-cron-secret") === cronSecret;
    if (!isCron) {
      const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: userData } = await admin.auth.getUser(token);
      if (!userData?.user) return json({ error: "로그인이 필요합니다." }, 401);
      const { data: profile } = await admin.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
      if (profile?.role !== "admin") return json({ error: "관리자만 사용할 수 있습니다." }, 403);
    }

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const action = body.action || "check";

    // 좌석 조회(어썸 매니저, 가장 오래 걸림)를 먼저 시작하고, 그동안 DB를 읽습니다.
    const seatsPromise = fetchSeatsShared();
    seatsPromise.catch(() => {}); // 아래에서 기다릴 때 오류를 다룹니다

    if (action === "seats" || action === "layout") {
      const seats = await seatsPromise;
      if (action === "seats") return json({ seats: seats.filter((s) => s.name) });
      // AF 좌석 좌표는 방 안에서의 위치라서, 방 위치를 더해 전체 도면 좌표로 바꿉니다.
      const roomByNo = new Map(lastLayout.rooms.map((r) => [r.no, r]));
      const placed = seats.map((s) => {
        const room = roomByNo.get(s.room);
        return { ...s, x: s.x + (room?.x || 0), y: s.y + (room?.y || 0) };
      });
      return json({ seats: placed, ...lastLayout });
    }

    const kst = nowKst();
    const checkMinutes = body.time ? toMinutes(body.time) : kst.minutes;
    const day = body.day && DAYS.includes(body.day) ? body.day : kst.day;
    const slot = body.slot || "manual";

    // 관리형 학생 + 이름
    const { data: infos, error: infoError } = await admin
      .from("student_info")
      .select("user_id, seat_no, student_phone, parent_phone, is_managed")
      .eq("is_managed", true);
    if (infoError) throw infoError;

    const ids = (infos || []).map((i) => i.user_id);
    const taggedPromise = admin.from("profiles").select("name").like("name", "%(%)").then((r) => r);
    // 이름·오늘 시간표·오늘 예외는 서로 상관없으니 한꺼번에 읽습니다 (예전에는 하나씩 차례로)
    const [{ data: profiles }, { data: schedules }, { data: exceptions }] = ids.length
      ? await Promise.all([
        admin.from("profiles").select("id, name").in("id", ids),
        admin.from("schedules").select("user_id, title, start_time, end_time").eq("day", day).in("user_id", ids),
        admin
          .from("attendance_exceptions")
          .select("user_id, start_time, end_time, reason")
          .eq("on_date", kst.date)
          .in("user_id", ids),
      ])
      : [
        { data: [] as { id: string; name: string }[] },
        { data: [] as { user_id: string; title: string; start_time: string; end_time: string }[] },
        { data: [] as { user_id: string; start_time: string | null; end_time: string | null; reason: string | null }[] },
      ];
    const nameById = new Map((profiles || []).map((p) => [p.id, p.name || ""]));

    // 오늘 요일 시간표 (외부 일정)
    const busyById = new Map<string, { title: string; start: number; end: number }[]>();
    for (const s of schedules || []) {
      const list = busyById.get(s.user_id) || [];
      list.push({ title: s.title, start: toMinutes(s.start_time), end: toMinutes(s.end_time) });
      busyById.set(s.user_id, list);
    }

    // 오늘 등록된 예외 (학부모가 미리 알려 준 결석·지각). 시간이 비어 있으면 하루 종일.
    const exceptionsById = new Map<string, { start: number; end: number; reason: string }[]>();
    for (const e of exceptions || []) {
      const list = exceptionsById.get(e.user_id) || [];
      list.push({
        start: e.start_time ? toMinutes(e.start_time) : 0,
        end: e.end_time ? toMinutes(e.end_time) : 24 * 60,
        reason: e.reason || "",
      });
      exceptionsById.set(e.user_id, list);
    }

    // DB를 다 읽었으면 좌석 조회가 끝나기를 기다립니다.
    const seats = await seatsPromise;
    // 관리형이 아닌 동명이인의 자리도 구분하려고 "(번호)"가 붙은 이름은 전체에서 읽습니다.
    const { data: tagged, error: taggedError } = await taggedPromise;
    if (taggedError) throw taggedError;
    const findSeat = makeSeatFinder(seats, (tagged || []).map((p) => p.name || ""));

    // 한 학생의 특정 시각 결과 (외부일정 > 예외 > 좌석 상태)
    const judge = (userId: string, minutes: number, seat: Seat | undefined) => {
      const busy = (busyById.get(userId) || []).find((b) => b.start <= minutes && minutes < b.end);
      const excused = (exceptionsById.get(userId) || []).find((e) => e.start <= minutes && minutes < e.end);
      let result: string;
      if (busy) result = "외부일정";
      else if (excused) result = "예외";
      else if (!seat || !seat.name) result = "좌석없음";
      else if (seat.state === "입실") result = "등원";
      else if (seat.state === "외출") result = "외출";
      else result = "미등원";
      return { result, busy_title: busy?.title || "", exception_reason: excused ? excused.reason || "예외" : "" };
    };

    const rows = (infos || []).map((info) => {
      const name = nameById.get(info.user_id) || "";

      // 좌석 번호 우선, 안 맞으면 이름으로 찾기 (동명이인이면 추측하지 않음)
      const seat = findSeat(name, info.seat_no);

      const base = {
        user_id: info.user_id,
        name,
        seat_no: seat?.seatNo ?? info.seat_no ?? seatTag(name),
        af_name: seat?.name || "",
        af_state: seat?.state || "",
        student_phone: info.student_phone || "",
        parent_phone: info.parent_phone || "",
      };
      if (action === "board") {
        // 좌석은 한 번만 가져오고, 세 확인 시각과 지금을 한꺼번에 계산합니다.
        const slots: Record<string, ReturnType<typeof judge>> = {};
        for (const [key, t] of Object.entries(BOARD_TIMES)) slots[key] = judge(info.user_id, toMinutes(t), seat);
        slots.now = judge(info.user_id, kst.minutes, seat);
        return { ...base, ...slots.now, slots };
      }
      return { ...base, ...judge(info.user_id, checkMinutes, seat) };
    });

    rows.sort((a, b) => (a.seat_no ?? 999) - (b.seat_no ?? 999));

    if (action === "board") {
      return json({ date: kst.date, day, now: toHHMM(kst.minutes), times: BOARD_TIMES, rows });
    }

    if (body.record || (isCron && action === "check")) {
      const expected = rows.filter((r) => r.result !== "외부일정" && r.result !== "예외");
      if (expected.length) {
        const { error } = await admin.from("attendance_checks").insert(
          expected.map((r) => ({
            check_date: kst.date,
            check_time: toHHMM(checkMinutes),
            slot,
            user_id: r.user_id,
            student_name: r.name,
            seat_no: r.seat_no,
            af_state: r.af_state || "없음",
            result: r.result,
          })),
        );
        if (error) throw error;
      }
    }

    return json({ date: kst.date, day, time: toHHMM(checkMinutes), slot, rows });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});
