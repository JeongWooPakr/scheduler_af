import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import Timetable from '../timetable/Timetable';
import StudentInfoManager from './StudentInfoManager';
import AttendanceCheck from './AttendanceCheck';
import StudentConduct from './StudentConduct';
import { resolveAdminView, saveAdminView } from './adminViews';
import './AdminPage.css';

const AdminPage = () => {
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  // 현재 보고 있는 탭: 화면 아래 탭바에서 고릅니다 (주소의 ?view=)
  // 처음 열면 등원 확인 탭. 같은 창에서 새로고침하면 보던 탭을 그대로 (sessionStorage)
  const location = useLocation();
  const navigate = useNavigate();
  const activeView = resolveAdminView(location.search);
  useEffect(() => {
    saveAdminView(activeView);
  }, [activeView]);
  // 등원 확인의 좌석 보기에서 "기록 보기"를 누르면 상벌점 탭에서 그 학생 기록을 펼칩니다.
  const conductFocus = activeView === 'conduct' ? location.state?.conductFocus || null : null;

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

  // 학생 목록을 기다리지 않고 탭 화면을 바로 띄웁니다. (목록은 도착하는 대로 채워짐)

  return (
    <div className="admin-container">
      {/* 학생 시간표 조회 탭일 때만 학생 목록을 보여줍니다. */}
      {activeView === 'timetable' && (
        <aside className="student-sidebar">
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
          {loading && <p className="student-search-empty">불러오는 중이에요...</p>}
          {!loading && filteredStudents.length === 0 && (
            <p className="student-search-empty">검색 결과가 없습니다.</p>
          )}
        </aside>
      )}
      <main className="timetable-view">
        {error && <div className="admin-error">{error}</div>}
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
              navigate('/admin?view=conduct', { state: { conductFocus: id } });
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
