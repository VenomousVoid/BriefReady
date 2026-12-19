import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { BriefProvider } from './context/BriefContext';
import { ToastProvider } from './features/app/Toast';
import BriefReadyFlow from './features/app/BriefReadyFlow';
import DashboardPage from './features/dashboard/DashboardPage';
import AnswerPage from './features/answer/AnswerPage';

function App() {
  return (
    <AuthProvider>
      <BriefProvider>
        <ToastProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<BriefReadyFlow />} path="/" />
              <Route element={<BriefReadyFlow sampleData />} path="/test" />
              <Route element={<DashboardPage />} path="/dashboard" />
              <Route element={<AnswerPage />} path="/answer" />
              <Route element={<Navigate replace to="/" />} path="*" />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </BriefProvider>
    </AuthProvider>
  );
}

export default App;
