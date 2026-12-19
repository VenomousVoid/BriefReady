import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AnswerPage from './features/answer/AnswerPage';

const FreelancerRoutes = lazy(async () => {
  const [
    { AuthProvider },
    { BriefProvider },
    { ToastProvider },
    { default: BriefReadyFlow },
    { default: DashboardPage },
  ] = await Promise.all([
    import('./context/AuthContext'),
    import('./context/BriefContext'),
    import('./features/app/Toast'),
    import('./features/app/BriefReadyFlow'),
    import('./features/dashboard/DashboardPage'),
  ]);

  function RoutesWithAuth() {
    return (
      <AuthProvider>
        <BriefProvider>
          <ToastProvider>
            <Routes>
              <Route element={<BriefReadyFlow />} path="/" />
              <Route element={<BriefReadyFlow sampleData />} path="/test" />
              <Route element={<DashboardPage />} path="/dashboard" />
              <Route element={<Navigate replace to="/" />} path="*" />
            </Routes>
          </ToastProvider>
        </BriefProvider>
      </AuthProvider>
    );
  }

  return { default: RoutesWithAuth };
});

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AnswerPage />} path="/answer" />
        <Route
          element={
            <Suspense fallback={null}>
              <FreelancerRoutes />
            </Suspense>
          }
          path="*"
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
