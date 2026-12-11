import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { BriefProvider } from './context/BriefContext';
import PastePage from './features/paste/PastePage';
import MaskPlaceholder from './features/dhruv/MaskPlaceholder';
import ReviewPage from './features/kunal/ReviewPage';
import BriefPage from './features/kunal/BriefPage';
import QuestionsPage from './features/kunal/QuestionsPage';
import ClientReplyPage from './features/kunal/ClientReplyPage';
import TestIntegration from './features/kunal/TestIntegration';

const steps = [
  { path: '/', label: 'Paste' },
  { path: '/mask', label: 'Mask' },
  { path: '/review', label: 'Review' },
  { path: '/brief', label: 'Brief' },
  { path: '/questions', label: 'Questions' },
];

function AppLayout() {
  const location = useLocation();

  return (
    <div className="app-shell">
      <header className="site-header">
        <Link className="brand" to="/" aria-label="BriefReady home">BriefReady</Link>
        <nav aria-label="Brief steps">
          {steps.map((step, index) => (
            <Link
              aria-current={location.pathname === step.path ? 'step' : undefined}
              className={location.pathname === step.path ? 'nav-link active' : 'nav-link'}
              key={step.path}
              to={step.path}
            >
              <span className="step-number">{index + 1}</span>
              <span>{step.label}</span>
            </Link>
          ))}
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<PastePage />} />
        <Route path="/test" element={<TestIntegration />} />
        <Route path="/mask" element={<MaskPlaceholder />} />
        <Route path="/review" element={<ReviewPage />} />
        <Route path="/brief" element={<BriefPage />} />
        <Route path="/questions" element={<QuestionsPage />} />
        <Route path="/reply" element={<ClientReplyPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer>Clearer projects start with clearer conversations.</footer>
    </div>
  );
}

function App() {
  return (
    <BriefProvider>
      <BrowserRouter>
        <AppLayout />
      </BrowserRouter>
    </BriefProvider>
  );
}

export default App;
