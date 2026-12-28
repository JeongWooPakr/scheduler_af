import { baseName, seatTag, makeSeatFinder } from './studentName';

const NAMES = ['이민재', '이민재(50)', '김 하늘'];
const seat = (seatNo, name) => ({ seatNo, name });

test('이름에서 좌석 번호를 나눈다', () => {
  expect([baseName('이민재 (50)'), seatTag('이민재 (50)')]).toEqual(['이민재', 50]);
  expect([baseName('김정원(중3)'), seatTag('김정원(중3)')]).toEqual(['김정원(중3)', null]);
});

test('AF에 둘 다 "이민재"여도 각자 자리를 찾는다', () => {
  const find = makeSeatFinder([seat(12, '이민재'), seat(50, '이민재')], NAMES);
  expect(find('이민재(50)', null).seatNo).toBe(50);
  expect(find('이민재', null).seatNo).toBe(12);
  expect(find('이민재', 12).seatNo).toBe(12);
});

test('한 명만 앉아 있을 때 다른 이민재의 자리를 가져가지 않는다', () => {
  const only12 = makeSeatFinder([seat(12, '이민재'), seat(50, '')], NAMES);
  expect(only12('이민재(50)', 50)).toBeUndefined();
  const only50 = makeSeatFinder([seat(12, ''), seat(50, '이민재')], NAMES);
  expect(only50('이민재', 12)).toBeUndefined();
});

test('AF에도 "이민재(50)"으로 적혀 있으면 자리를 옮겨도 찾는다', () => {
  const find = makeSeatFinder([seat(12, '이민재'), seat(33, '이민재(50)')], NAMES);
  expect(find('이민재(50)', 50).seatNo).toBe(33);
  expect(find('이민재', null).seatNo).toBe(12);
});

test('번호 없는 동명이인이 둘이면 추측하지 않고, 보통 학생은 전처럼 이름으로 찾는다', () => {
  const find = makeSeatFinder([seat(1, '이민재'), seat(2, '이민재'), seat(7, '김하늘')], ['이민재', '김 하늘']);
  expect(find('이민재', null)).toBeUndefined();
  expect(find('김 하늘', 3).seatNo).toBe(7);
});
