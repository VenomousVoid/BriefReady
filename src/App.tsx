import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { BriefProvider } from './context/BriefContext';
import Workspace from './features/workspace/Workspace';

function App() {
  return (
    <BriefProvider>
      <BrowserRouter>
        <div className="app-shell">
          <Routes>
            <Route element={<Workspace />} path="/" />
            <Route element={<Workspace sampleData />} path="/test" />
            <Route element={<Navigate replace to="/" />} path="*" />
          </Routes>
        </div>
      </BrowserRouter>
    </BriefProvider>
  );
}

export default App;
