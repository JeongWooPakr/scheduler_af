-- 같은 학생·같은 요일에 시간이 겹치는 일정은 저장하지 않기 (2026-12-27, 정우 님 요청)
-- 아직 운영 DB에 적용 안 함. 정우 님이 "올려" 하면 적용.
-- 겹치면 아무것도 지우지 않고(DELETE 전에 검사) 오류를 돌려줘서, 기존 시간표는 그대로 남습니다.
CREATE OR REPLACE FUNCTION public.overwrite_user_schedule(p_user_id uuid, p_schedules jsonb)
 RETURNS SETOF schedules
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, extensions
AS $function$
DECLARE
  student_name_var TEXT;
  clash TEXT;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user_id AND NOT public.is_admin()) THEN
    RAISE EXCEPTION '접근 권한이 없습니다.';
  END IF;

  SELECT a->>'day' || '요일 ' || (a->>'title') || ' / ' || (b->>'title') INTO clash
  FROM jsonb_array_elements(p_schedules) WITH ORDINALITY AS x(a, i)
  JOIN jsonb_array_elements(p_schedules) WITH ORDINALITY AS y(b, j)
    ON x.i < y.j
   AND a->>'day' = b->>'day'
   AND (a->>'start_time')::time < (b->>'end_time')::time
   AND (b->>'start_time')::time < (a->>'end_time')::time
  LIMIT 1;
  IF clash IS NOT NULL THEN
    RAISE EXCEPTION '겹치는 일정이 있어 저장하지 않았습니다: %', clash;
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
REVOKE EXECUTE ON FUNCTION public.overwrite_user_schedule(uuid, jsonb) FROM anon, public;
