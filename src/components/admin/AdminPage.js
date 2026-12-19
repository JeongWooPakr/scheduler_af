import React, { useState, useEffect } from 'react';
import { supabase } from '../../supabaseClient';
import Timetable from '../timetable/Timetable';
import StudentInfoManager from './StudentInfoManager';
import AttendanceCheck from './AttendanceCheck';
import StudentConduct from './StudentConduct';
import './AdminPage.css';

const ADMIN_VIEW_KEY = 'admin-view';
const ADMIN_VIEWS = ['timetable', 'conduct', 'attendance', 'studentInfo'];

const AdminPage = () => {
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  // 현재 보고 있는 탭
  // 마지막에 보던 탭을 기억해서, 나갔다 들어와도 그 탭으로 열리게
  const [activeView, setActiveViewState] = useState(() => {
    try {
      const saved = window.localStorage.getItem(ADMIN_VIEW_KEY);
      return ADMIN_VIEWS.includes(saved) ? saved : 'timetable';
    } catch (e) {
      return 'timetable';
    }
  });
  const setActiveView = (next) => {
    setActiveViewState(next);
    try {
      window.localStorage.setItem(ADMIN_VIEW_KEY, next);
    } catch (e) {
      // 저장 못 해도 괜찮음
    }
  };
  // 등원 확인의 좌석 보기에서 "기록 보기"를 누르면 상벌점 탭에서 그 학생 기록을 펼칩니다.
  const [conductFocus, setConductFocus] = useState(null);

  useEffect(() => {
    const fetchStudents = async () => {
      const { data, error } = await supabase.rpc('get_all_students');
      if (error) {
        setError('학생 목록을 불러오는데 실패했습니다.');
        console.error(error);
      } else {
        setStudents(data || []);
      }
      setLoading(false);
    };
    fetchStudents();
  }, []);

  const handleStudentSelect = (student) => {
    const mockUser = { id: student.id, name: student.name };
    setSelectedStudent(mockUser);
  };

  const normalizedStudentSearch = studentSearch.trim().toLowerCase();
  const filteredStudents = students.filter((student) =>
    (student.name || '').toLowerCase().includes(normalizedStudentSearch)
  );

  if (loading) return <div>로딩 중...</div>;
  if (error) return <div>{error}</div>;

  return (
    <div className="admin-container">
      <aside className="student-sidebar">
        {/* [추가] 뷰 전환 탭 */}
        <div className="view-switcher">
          <button
            onClick={() => setActiveView('timetable')}
            className={activeView === 'timetable' ? 'active' : ''}
          >
            학생 시간표 조회
          </button>
          <button
            onClick={() => {
              setConductFocus(null);
              setActiveView('conduct');
            }}
            className={activeView === 'conduct' ? 'active' : ''}
          >
            상벌점
          </button>
          <button
            onClick={() => setActiveView('attendance')}
            className={activeView === 'attendance' ? 'active' : ''}
          >
            등원 확인
          </button>
          <button
            onClick={() => setActiveView('studentInfo')}
            className={activeView === 'studentInfo' ? 'active' : ''}
          >
            학생 정보 관리
          </button>
        </div>

        {/* 학생 시간표 조회 뷰일 때만 학생 목록을 보여줍니다. */}
        {activeView === 'timetable' && (
          <>
            <h2>학생 목록</h2>
            <input
              type="search"
              className="student-search-input"
              placeholder="학생 이름 검색"
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              aria-label="학생 이름 검색"
            />
            <ul>
              {filteredStudents.map((student) => (
                <li
                  key={student.id}
                  onClick={() => handleStudentSelect(student)}
                  className={selectedStudent?.id === student.id ? 'active' : ''}
                >
                  {student.name}
                </li>
              ))}
            </ul>
            {filteredStudents.length === 0 && (
              <p className="student-search-empty">검색 결과가 없습니다.</p>
            )}
          </>
        )}
      </aside>
      <main className="timetable-view">
        {activeView === 'timetable' ? (
          selectedStudent ? (
            <Timetable key={selectedStudent.id} user={selectedStudent} isAdminView={true} />
          ) : (
            <div className="placeholder">학생을 선택하면 시간표가 표시됩니다.</div>
          )
        ) : activeView === 'studentInfo' ? (
          <StudentInfoManager students={students} />
        ) : activeView === 'attendance' ? (
          <AttendanceCheck
            students={students}
            onOpenRecords={(id) => {
              setConductFocus(id);
              setActiveView('conduct');
            }}
          />
        ) : (
          <StudentConduct key={`list-${conductFocus || ''}`} mode="list" students={students} focusId={conductFocus} />
        )}
      </main>
    </div>
  );
};

export default AdminPage;
