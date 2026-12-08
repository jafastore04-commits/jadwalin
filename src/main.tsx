import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const basePath = import.meta.env.BASE_URL;
console.log('Base path saya adalah:', basePath);

createRoot(document.getElementById('root')!).render(<App />);
