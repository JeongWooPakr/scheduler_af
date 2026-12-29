// 시험용 가짜 Supabase. 운영 DB / 서버 함수 / Awesome Manager에 접속하지 않습니다.
// 표(tables)는 메모리 배열이고, insert·delete는 calls에 남겨서 시험에서 확인합니다.

export const LAYOUT = {
  seats: [
    { seatNo: 1, name: '김등원', state: '입실', room: '1', x: 0, y: 0 },
    { seatNo: 2, name: '이미등', state: '퇴실', room: '1', x: 80, y: 0 },
    { seatNo: 3, name: '박학원', state: '퇴실', room: '1', x: 160, y: 0 },
    { seatNo: 4, name: '최외출', state: '외출', room: '1', x: 240, y: 0 },
    { seatNo: 5, name: '정일반', state: '입실', room: '1', x: 320, y: 0 },
    { seatNo: 6, name: '', state: '', room: '1', x: 400, y: 0 },
  ],
  rooms: [{ no: '1', x: 0, y: 0, w: 500, h: 80 }],
  walls: [],
  etc: [],
};

const row = (user_id, name, seat_no, result, extra = {}) => ({
  user_id,
  name,
  seat_no,
  af_name: name,
  af_state: '',
  busy_title: '',
  exception_reason: '',
  student_phone: '',
  parent_phone: '',
  result,
  ...extra,
});

// 등원 확인은 오늘 결과만 지각과 연결되므로, 날짜는 테스트 날의 한국 날짜로 둡니다.
const todayKst = new Date(Date.now() + 9 * 3600 * 1000);
export const CHECK = {
  date: todayKst.toISOString().slice(0, 10),
  day: '일월화수목금토'[todayKst.getUTCDay()],
  time: '19:10',
  slot: 'manual',
  rows: [
    row('u1', '김등원', 1, '등원'),
    row('u2', '이미등', 2, '미등원'),
    row('u3', '박학원', 3, '외부일정', { busy_title: '수학학원' }),
    row('u4', '최외출', 4, '외출'),
    row('u7', '한좌석', null, '좌석없음'),
  ],
};

export const STUDENTS = [
  { id: 'u1', name: '김등원' },
  { id: 'u2', name: '이미등' },
  { id: 'u3', name: '박학원' },
  { id: 'u4', name: '최외출' },
  { id: 'u5', name: '정일반' }, // 관리형 아님
  { id: 'u7', name: '한좌석' },
];

export const freshState = () => ({
  layout: LAYOUT,
  check: CHECK,
  invokes: [], // 'layout' | 'check' | 'seats'
  inserts: [], // { table, row }
  deletes: [], // { table, id }
  tables: {
    student_points: [{ id: 'p1', user_id: 'u1', kind: '게임', points: 10, note: null, occurred_on: '2026-12-15', created_at: '2026-12-15T01:00:00Z' },
      { id: 'p2', user_id: 'u1', kind: 'SNS', points: 10, note: null, occurred_on: '2026-12-16', created_at: '2026-12-16T01:00:00Z' },
      { id: 'p3', user_id: 'u4', kind: '게임', points: 10, note: null, occurred_on: '2026-12-16', created_at: '2026-12-16T01:00:00Z' },
      { id: 'p4', user_id: 'u4', kind: 'SNS', points: 10, note: null, occurred_on: '2026-12-16', created_at: '2026-12-16T02:00:00Z' },
      { id: 'p5', user_id: 'u4', kind: '게임', points: 10, note: null, occurred_on: '2026-12-16', created_at: '2026-12-16T03:00:00Z' }],
    student_info: [
      { user_id: 'u1', is_managed: true, seat_no: 1 },
      { user_id: 'u2', is_managed: true, seat_no: 2 },
      { user_id: 'u3', is_managed: true, seat_no: 3 },
      { user_id: 'u4', is_managed: true, seat_no: 4 },
      { user_id: 'u5', is_managed: false, seat_no: 5 },
      { user_id: 'u7', is_managed: true, seat_no: null },
    ],
    conduct_resets: [],
    attendance_checks: [],
    attendance_exceptions: [],
    exception_inbox: [],
  },
});

// jest.mock('../../supabaseClient', () => require('./__fixtures__/fakeSupabase').mockModule) 로 씁니다.
// 상태는 global.__fake 에 둡니다 (시험마다 freshState()로 새로).
const query = (table) => {
  const st = global.__fake;
  let op = 'select';
  let rows = [...(st.tables[table] || [])];
  let inserted = null;
  const c = {
    select: () => c,
    order: () => c,
    gte: () => c,
    in: (col, vals) => {
      if (op === 'delete') {
        vals.forEach((val) => st.deletes.push({ table, [col]: val }));
        st.tables[table] = (st.tables[table] || []).filter((r) => !vals.includes(r[col]));
      } else rows = rows.filter((r) => vals.includes(r[col]));
      return c;
    },
    eq: (col, val) => {
      if (op === 'delete') {
        st.deletes.push({ table, [col]: val });
        st.tables[table] = (st.tables[table] || []).filter((r) => r[col] !== val);
      } else rows = rows.filter((r) => r[col] === val);
      return c;
    },
    insert: (row) => {
      op = 'insert';
      const list = Array.isArray(row) ? row : [row];
      inserted = list.map((r, i) => ({ id: `new${st.inserts.length + i + 1}`, created_at: new Date().toISOString(), ...r }));
      inserted.forEach((r) => st.inserts.push({ table, row: r }));
      st.tables[table] = [...(st.tables[table] || []), ...inserted];
      return c;
    },
    upsert: (row) => {
      op = 'insert';
      st.inserts.push({ table, row });
      return c;
    },
    delete: () => {
      op = 'delete';
      return c;
    },
    single: () => {
      op = op === 'insert' ? 'insert-single' : 'single';
      return c;
    },
    maybeSingle: () => c.single(),
    then: (resolve) => {
      if (op === 'insert-single') return resolve({ data: inserted[0], error: null });
      if (op === 'insert') return resolve({ data: inserted, error: null });
      if (op === 'delete') return resolve({ data: null, error: null });
      if (op === 'single') return resolve({ data: rows[0] || null, error: null });
      return resolve({ data: rows, error: null });
    },
  };
  return c;
};

export const mockModule = {
  supabase: {
    from: (table) => query(table),
    rpc: () => Promise.resolve({ data: [], error: null }),
    functions: {
      // CRA는 시험마다 jest.fn을 초기화하므로 일반 함수로 둡니다.
      invoke: (name, { body }) => {
        const action = body.action || 'check';
        global.__fake.invokes.push(action);
        if (action === 'board') {
          const c = global.__fake.check;
          const pick = (r) => ({ result: r.result, busy_title: r.busy_title, exception_reason: r.exception_reason });
          const board = {
            ...c,
            now: c.time,
            times: { morning: '09:10', lunch: '13:40', dinner: '19:10' },
            rows: c.rows.map((r) => ({ ...r, slots: { morning: pick(r), lunch: pick(r), dinner: pick(r), now: pick(r) } })),
          };
          return Promise.resolve({ data: board, error: null });
        }
        if (action === 'seats') {
          return Promise.resolve({ data: { seats: (global.__fake.liveSeats || global.__fake.layout.seats).filter((s) => s.name) }, error: null });
        }
        return Promise.resolve({ data: action === 'layout' ? global.__fake.layout : global.__fake.check, error: null });
      },
    },
  },
};
