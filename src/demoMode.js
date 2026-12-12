// 체험(데모) 모드: 운영 DB에 접속하지 않고 이 브라우저 안에만 저장합니다.
// 빌드할 때 REACT_APP_DEMO=1 을 줄 때만 켜집니다. 운영 빌드(Netlify)에서는 꺼져 있어요.
export const IS_DEMO = process.env.REACT_APP_DEMO === '1';

export const DEMO_USER = { id: 'demo-student', email: 'demo@study.com', name: '체험 학생' };

const KEY = 'af-demo-schedules-v1';

const SAMPLE = [
  ...['월', '화', '수', '목', '금'].map((day) => ({ day, title: '학교', start: '08:00', end: '16:00', color: '#FDFFB6' })),
  ...['월', '수', '금'].map((day) => ({ day, title: '영어 학원', start: '18:30', end: '21:30', color: '#9BF6FF' })),
  { day: '화', title: '수학', start: '18:30', end: '21:30', color: '#FFD6A5' },
  { day: '토', title: '수학 과외', start: '13:00', end: '17:00', color: '#CAFFBF' },
];

export const demoLoad = () => {
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : SAMPLE;
    return list.map((c, i) => ({ ...c, id: c.id || `demo_${i}` }));
  } catch (e) {
    return SAMPLE.map((c, i) => ({ ...c, id: `demo_${i}` }));
  }
};

export const demoSave = (classes) => {
  const saved = classes.map((c, i) => ({ ...c, id: `demo_${Date.now()}_${i}` }));
  try {
    window.localStorage.setItem(KEY, JSON.stringify(saved));
  } catch (e) {
    // 저장소를 못 쓰는 환경(미리보기 등)에서는 화면에만 남김
  }
  return saved;
};

export const demoReset = () => {
  try {
    window.localStorage.removeItem(KEY);
  } catch (e) {
    // 무시
  }
};
