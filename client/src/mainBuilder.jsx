import {StrictMode} from 'react';
import {ToastContainer} from 'react-toastify';
import {BrowserRouter} from 'react-router-dom';
import {createRoot} from 'react-dom/client';
import MyApp from './components/myApp';
import ErrorBoundary from './components/ErrorBoundary';
import axios from 'axios';
import { installSessionRetry } from './lib/session';
import './assets/style/index.css'
import './assets/style/baseStyle.css'

installSessionRetry(axios);

createRoot(document.getElementById('rootContainer')).render(
    <StrictMode>
        
            <BrowserRouter>
                <ErrorBoundary>
                    <MyApp/>
                </ErrorBoundary>
            </BrowserRouter>
        
        <ToastContainer
            position='top-right'
            autoClose={3000}
            hideProgressBar={false}
            newestOnTop
            closeOnClick
            rtl={false}
            draggable
            pauseOnHover
            theme='dark'
            toastClassName="custom-toast"
        />
    </StrictMode>
)

const loader = document.getElementById("mainAppLoader");
if (loader) loader.remove();


//merge 3 apis
