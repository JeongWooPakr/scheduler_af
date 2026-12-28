// 동명이인 이름 규칙: "이민재(50)" = 50번 좌석에 앉는 이민재.
// Awesome Manager에는 "이민재"로만 적혀 있어도 좌석 번호로 구분합니다.
// 같은 규칙이 supabase/functions/attendance-check/index.ts 에도 있습니다. 고칠 때 같이 고치세요.

// 띄어쓰기를 무시한 이름
export const nameKey = (name) => (name || '').replace(/\s+/g, '');
// 뒤에 붙인 (숫자)를 뺀 이름
export const baseName = (name) => nameKey(name).replace(/\(\d+\)$/, '');
// 뒤에 붙인 좌석 번호 (없으면 null)
export const seatTag = (name) => {
  const m = nameKey(name).match(/\((\d+)\)$/);
  return m ? Number(m[1]) : null;
};

// 학생 이름·좌석 번호 → 실제 좌석. 누구인지 확실하지 않으면 undefined (다른 학생에게 붙이지 않음)
// allNames: 전체 학생 이름 (번호가 붙은 동명이인의 좌석을 다른 학생이 가져가지 않게)
export const makeSeatFinder = (seats, allNames) => {
  const named = seats.filter((s) => s.name);
  const reserved = new Set(allNames.filter((n) => seatTag(n)).map((n) => `${baseName(n)}|${seatTag(n)}`));

  return (name, seatNo) => {
    if (!nameKey(name)) return undefined;
    const base = baseName(name);
    const tag = seatTag(name);
    const mine = named.filter((s) => {
      if (baseName(s.name) !== base) return false;
      const afTag = seatTag(s.name);
      if (tag) return afTag === null || afTag === tag;
      return afTag === null && !reserved.has(`${base}|${Number(s.seatNo)}`);
    });
    const at = (no) => (no ? mine.find((s) => Number(s.seatNo) === Number(no)) : undefined);
    const exact = at(seatNo) || at(tag);
    if (exact) return exact;
    // 자리를 옮긴 경우: 이름만으로 한 자리로 좁혀질 때만. 번호가 붙은 학생은 번호까지 같은 이름이어야 함
    const moved = tag ? mine.filter((s) => seatTag(s.name) === tag) : mine;
    return moved.length === 1 ? moved[0] : undefined;
  };
};
