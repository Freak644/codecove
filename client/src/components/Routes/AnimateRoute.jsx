import { UnivuUserInfo } from "../../lib/basicUserinfo";
import ErrorBoundary from "../ErrorBoundary";
import { PostActionProvider } from "../../Page/DashboardLayout/miniCom/PostActions";
import {Routes,Route} from 'react-router-dom';
import { useEffect, useState, lazy, Suspense } from "react";
import PageTransition from '../../assets/animations/framerMotion';
import HomeSkeleton from '../../Page/DashboardLayout/skeletonForHome';
import POSTSkeloten from '../../Page/DashboardLayout/skeleton/noBGSkeleton';
import ExplorSkel from '../../Page/Explore/skelton';
import BaseSuggestion from '../../Page/Explore/suggestionWML/baseSuggestion';
import CreatePostContainer from '../../Page/Promulgation/mainCreateCom';
const CreateProjectPage = lazy(() => import("../../Page/Projects/CreateProjectPage"));
const ProjectPage = lazy(() => import("../../Page/Projects/ProjectPage"));
const HomePage = lazy(() => import('../../Page/DashboardLayout/HomePage'));
const ProfilePage = lazy(() => import('../../Page/userProfile/ProfilePage'));
const PostANDComment = lazy(() => import('../../Page/DashboardLayout/maximizeThings/noBGComment'));
const Settings = lazy(() => import("../../Page/Settings/Settings"));
const ChatPage = lazy(() => import("../../Page/ChatElemets/ChatPage"));
const BaseExplore = lazy(() => import('../../Page/Explore/baseExplore'));
const Notifications = lazy(() => import("../../Page/Notification/Components/notificationFeed"));
const NotFound = lazy(() => import('../../GlobalComponent/404NotFound'));
const MaximizeContainer = lazy(()=> import("../../Page/DashboardLayout/maximizeThings/baseContainer"))
const Achievements = lazy(() => import("../../Page/Achievements/Achievements"));
export default function AnimateRoute({location}) {
    const background = location.state?.background;

    const viewer = UnivuUserInfo(s=>s.userInfo?.user_id);
    const onChat = /^\/chat\/?$/i.test((background || location).pathname);
    const [started, start] = useState(null);
    useEffect(()=>{if(onChat) start(viewer);},[onChat,viewer]);
    const shouldAnimate = location.pathname.startsWith("/Lab");
    
    return(
        <PostActionProvider>
            {(onChat || (viewer && started === viewer)) && (
                <div className="routeContainer " hidden={!onChat}>
                    <ErrorBoundary resetKey="/Chat">
                        <Suspense fallback={<p role="status" className="text-skin-text">Loading chat…</p>}>
                            <ChatPage key={viewer} viewer={viewer} visible={onChat && !background}/>
                        </Suspense>
                    </ErrorBoundary>
                </div>
            )}
         {!onChat && <div className='routeContainer'>
                  <PageTransition location={background || location} key={(background || location).pathname} shouldAnimat={shouldAnimate} >
                    <Routes location={background || location}>
                        <Route path='/' element={<Suspense fallback={<HomeSkeleton/>}>
                            <HomePage trackWatches={!background} />
                        </Suspense>} />

                        <Route path="/Notifications" element={<Suspense fallback={null}>
                            <Notifications />
                        </Suspense>} />
                        <Route path="/Create/new_post" element={<CreatePostContainer />} />

                        <Route path='/Lab/:username' element={<Suspense fallback={null}>
                            <ProfilePage/>
                        </Suspense>} />

                        <Route path='/post/:pID' element={<Suspense fallback={<POSTSkeloten/>}>
                            <PostANDComment trackWatches={!background} />
                        </Suspense>} />

                        <Route path="/projects/new" element={<Suspense fallback={<POSTSkeloten/>}>
                            <CreateProjectPage />
                        </Suspense>} />
                        <Route path="/project/:id/*" element={<Suspense fallback={<POSTSkeloten/>}>
                            <ProjectPage trackWatches={!background} />
                        </Suspense>} />
                        <Route path="/Settings" element={<Suspense fallback={null}><Settings/></Suspense>} />
                        <Route path='/Explore' element={<Suspense fallback={<ExplorSkel/>}>
                            <BaseExplore/>
                        </Suspense>} />

                        <Route path='/suggestion/:post_id' element={<Suspense fallback={<HomeSkeleton/>}>
                            <BaseSuggestion/>
                        </Suspense>} />

                        
                        <Route path="/Achievements/:username?" element={<Suspense fallback={null}>
                            <Achievements />
                        </Suspense>} />
                        <Route path='*' element={<Suspense fallback={null}>
                            <NotFound/>
                        </Suspense>} />
                    </Routes>
                </PageTransition>
            </div>}
            {background && 
                <div className='thornPrincess'>
                    <Routes >
                        <Route path='/post/:pID' element={<Suspense fallback={<POSTSkeloten/>}>
                            <MaximizeContainer/>
                        </Suspense>} />
                        <Route path='/Create/:pID' element={<Suspense fallback={<POSTSkeloten/>}>
                            <CreatePostContainer/>
                        </Suspense>} />
                    </Routes>
                </div>
            }
        </PostActionProvider>
    )
}
