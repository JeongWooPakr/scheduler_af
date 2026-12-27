import { act, render, screen } from '@testing-library/react';
import Layout from './Layout';

// react-router 7은 이 시험 환경에서 바로 못 불러와서, 쓰는 부분만 간단히 흉내 냅니다.
let mockLocation = { pathname: '/', search: '' };
jest.mock(
  'react-router-dom',
  () => ({
    Outlet: () => null,
    Link: ({ to, children, ...rest }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
    useLocation: () => mockLocation,
  }),
  { virtual: true }
);
jest.mock('../supabaseClient', () => ({ supabase: { auth: { signOut: async () => ({}) } } }));

test('학생은 아래 탭에 내 시간표만 보인다', () => {
  mockLocation = { pathname: '/', search: '' };
  render(<Layout user={{ id: 'u' }} isAdmin={false} />);
  const tabs = screen.getByRole('navigation', { name: '메인 탭' });
  expect(tabs).toHaveTextContent('내 시간표');
  expect(tabs).not.toHaveTextContent('등원 확인');
});

test('관리자는 아래 탭에 관리자 탭 4개가 보이고, 보고 있는 탭이 표시된다', () => {
  window.sessionStorage.clear();
  mockLocation = { pathname: '/admin', search: '?view=conduct' };
  render(<Layout user={{ id: 'u' }} isAdmin />);
  ['내 시간표', '등원 확인', '학생 시간표 조회', '상벌점', '학생 정보 관리'].forEach((label) => {
    expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
  });
  expect(screen.getByRole('link', { name: '상벌점' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: '내 시간표' })).not.toHaveAttribute('aria-current');
  expect(screen.getByRole('link', { name: '등원 확인' })).toHaveAttribute('href', '/admin?view=attendance');
});

test('아래로 스크롤하면 탭바가 줄어들고, 위로 올리면 다시 펼쳐진다', () => {
  mockLocation = { pathname: '/', search: '' };
  const { container } = render(<Layout user={{ id: 'u' }} isAdmin />);
  const main = container.querySelector('.app-content');
  const nav = screen.getByRole('navigation', { name: '메인 탭' });
  const scrollTo = (y) => {
    Object.defineProperty(main, 'scrollTop', { value: y, configurable: true });
    act(() => {
      main.dispatchEvent(new Event('scroll'));
    });
  };
  scrollTo(0);
  scrollTo(200);
  expect(nav).toHaveClass('shrunk');
  scrollTo(120);
  expect(nav).not.toHaveClass('shrunk');
  scrollTo(300);
  expect(nav).toHaveClass('shrunk');
  scrollTo(10);
  expect(nav).not.toHaveClass('shrunk');
});
