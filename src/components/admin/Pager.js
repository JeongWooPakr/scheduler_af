import React, { useEffect, useState } from 'react';

// 목록을 한 페이지 10명씩 나눕니다. resetKey(필터·검색 등)가 바뀌면 1페이지로 돌아갑니다.
export const PAGE_SIZE = 10;

export const usePaged = (list, resetKey) => {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [resetKey]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  return {
    items: list.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE),
    page: current,
    pages,
    total: list.length,
    setPage,
  };
};

const Pager = ({ page, pages, total, setPage }) => {
  if (total <= PAGE_SIZE) return null;
  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, from + PAGE_SIZE - 1);
  return (
    <nav className="pager" aria-label="페이지">
      <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>
        이전
      </button>
      {Array.from({ length: pages }, (_, i) => (
        <button
          key={i}
          type="button"
          className={i === page ? 'on' : ''}
          aria-current={i === page ? 'page' : undefined}
          onClick={() => setPage(i)}
        >
          {i + 1}
        </button>
      ))}
      <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
        다음
      </button>
      <span className="pager-range">
        {from}~{to} / 총 {total}명
      </span>
    </nav>
  );
};

export default Pager;
