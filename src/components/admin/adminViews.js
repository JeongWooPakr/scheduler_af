// 관리자 화면의 탭들. 아래 유리 탭바(Layout)와 관리자 페이지가 같이 씁니다.
export const ADMIN_VIEW_KEY = 'admin-view';
export const ADMIN_VIEWS = ['attendance', 'timetable', 'conduct', 'studentInfo'];

// 주소에 ?view= 가 있으면 그 탭, 없으면 같은 창에서 보던 탭(sessionStorage), 처음이면 등원 확인
export const resolveAdminView = (search) => {
  const fromUrl = new URLSearchParams(search || '').get('view');
  if (ADMIN_VIEWS.includes(fromUrl)) return fromUrl;
  try {
    const saved = window.sessionStorage.getItem(ADMIN_VIEW_KEY);
    return ADMIN_VIEWS.includes(saved) ? saved : 'attendance';
  } catch (e) {
    return 'attendance';
  }
};

export const saveAdminView = (view) => {
  try {
    window.sessionStorage.setItem(ADMIN_VIEW_KEY, view);
  } catch (e) {
    // 저장 못 해도 괜찮음
  }
};
