import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

document.documentElement.classList.toggle('night',localStorage.getItem('night')==='true');
createRoot(document.getElementById('root')!).render(<App />);
