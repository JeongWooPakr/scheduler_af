-- 보안 수정 (2026-12-12) — 정우 님 확인 후 2026-12-12 운영 DB에 적용 완료. 다시 실행하지 않아도 됩니다.
--
-- 문제 1. overwrite_user_schedule / get_user_timetable_data 는 SECURITY DEFINER 인데
--         "누가 부르는지" 확인이 없고, 로그인 안 한 사용자(anon)도 실행할 수 있음
--         → 학생 id만 알면 남의 시간표를 지우거나 덮어쓰고, 읽을 수 있음.
-- 문제 2. profiles 정책이 FOR ALL + with_check 없음 → 학생이 자기 role 을 'admin' 으로 바꿀 수 있음.

-- 1) 시간표 덮어쓰기: 본인 또는 관리자만
CREATE OR REPLACE FUNCTION public.overwrite_user_schedule(p_user_id uuid, p_schedules jsonb)
 RETURNS SETOF schedules
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, extensions
AS $function$
DECLARE
  student_name_var TEXT;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user_id AND NOT public.is_admin()) THEN
    RAISE EXCEPTION '접근 권한이 없습니다.';
  END IF;

  DELETE FROM public.schedules WHERE user_id = p_user_id;
  SELECT name INTO student_name_var FROM public.profiles WHERE id = p_user_id;
  PERFORM net.http_post(
      url:='https://script.google.com/macros/s/AKfycbzoDzI7KVy0YOkKLvyug3n2EFFYQ3CEsz3HP9ZVaZyEMWNzXwk9_9xwL1u4C4wlrgLz/exec',
      body:=jsonb_build_object('student_name', student_name_var, 'schedules', p_schedules),
      headers:='{"Content-Type": "application/json"}'
  );
  RETURN QUERY
  INSERT INTO public.schedules (user_id, day, title, start_time, end_time, color)
  SELECT p_user_id, (item->>'day')::text, (item->>'title')::text, (item->>'start_time')::time, (item->>'end_time')::time, (item->>'color')::text
  FROM jsonb_array_elements(p_schedules) AS item
  RETURNING *;
END;
$function$;

-- 2) 시간표 읽기: 본인 또는 관리자만
CREATE OR REPLACE FUNCTION public.get_user_timetable_data(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  profile_name TEXT;
  schedules_data JSONB;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user_id AND NOT public.is_admin()) THEN
    RAISE EXCEPTION '접근 권한이 없습니다.';
  END IF;
  SELECT name INTO profile_name FROM public.profiles WHERE id = p_user_id;
  SELECT jsonb_agg(s) INTO schedules_data FROM public.schedules s WHERE s.user_id = p_user_id;
  RETURN jsonb_build_object('student_name', profile_name, 'schedules', COALESCE(schedules_data, '[]'::jsonb));
END;
$function$;

-- 3) 로그인 안 한 사용자는 이 함수들을 부를 수 없게
REVOKE EXECUTE ON FUNCTION public.overwrite_user_schedule(uuid, jsonb) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_user_timetable_data(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_schedule_for_student(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.get_all_students() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.overwrite_user_schedule(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_timetable_data(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_schedule_for_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_all_students() TO authenticated;

-- 4) 학생이 자기 role 을 바꾸지 못하게 (관리자·대시보드·서비스 키는 그대로 가능)
CREATE OR REPLACE FUNCTION public.guard_profile_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') AND NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' AND coalesce(NEW.role, 'student') <> 'student' THEN
      RAISE EXCEPTION '역할은 관리자만 정할 수 있습니다.';
    ELSIF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION '역할은 관리자만 바꿀 수 있습니다.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS profiles_guard_role ON public.profiles;
CREATE TRIGGER profiles_guard_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_role();
