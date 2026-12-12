import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BriefProvider } from './context/BriefContext';
import BriefReadyFlow from './features/app/BriefReadyFlow';

function App() {
  return (
    <BriefProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<BriefReadyFlow />} path="/" />
          <Route element={<BriefReadyFlow sampleData />} path="/test" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Routes>
      </BrowserRouter>
    </BriefProvider>
  );
}

export default App;
