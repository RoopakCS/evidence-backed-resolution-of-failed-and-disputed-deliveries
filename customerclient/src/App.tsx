import { loadAuthSession } from './api/authApi';
import { RegisterPage } from './pages/RegisterPage';

function App() {
  const initialSession = loadAuthSession();
  return <RegisterPage initialSession={initialSession} />;
}

export default App;
