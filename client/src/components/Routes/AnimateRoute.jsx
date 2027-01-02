import { UnivuUserInfo } from "../../lib/basicUserinfo";
import ErrorBoundary from "../ErrorBoundary";
import { PostActionProvider } from "../../Page/DashboardLayout/miniCom/PostActions";
import {Routes,Route,matchPath} from 'react-router-dom';
import { useEffect, useState, lazy, Suspense } from "react";
import PageTransition from '../../assets/animations/framerMotion';
import HomeSkeleton from '../../Page/DashboardLayout/skeletonForHome';
import POSTSkeloten from '../../Page/DashboardLayout/skeleton/noBGSkeleton';
import ExplorSkel from '../../Page/Explore/skelton';
import { pages } from "./pages";
import { ArticleListWait, ReaderWait } from "../loading/ArticleWait";
import { SettingsWait, ProfileWait, AchievementWait, ChatWait } from "../loading/PageWait";
import NotificationWait from "../../Page/Notification/notiSkel";
import { Rows } from "../loading/Shapes";

// A rejected React.lazy type holds its rejection. Recreate it only on an
// explicit retry and keep the parent navigation and other routes mounted.
function routePage(load) {
    let current = {Component:lazy(load), key:0};
    return function Page(props) {
        const [{Component, key}, setPage] = useState(current);
        function retry() {
            // React discards memoized values when mounting suspends. Keep the
            // replacement type stable across retries and subsequent visits.
            current = {Component:lazy(load), key:current.key+1};
            setPage(current);
        }
        return <ErrorBoundary key={key} inline onRetry={retry}>
            <Component {...props}/>
        </ErrorBoundary>;
    };
}

const BaseSuggestion = routePage(() => pages.BaseSuggestion());
const CreatePostContainer = routePage(() => pages.CreatePostContainer());
const Network = routePage(() => pages.Network());
const Events = routePage(() => pages.Events());
const Articles = routePage(() => pages.Articles());
const ArticleWriter = routePage(() => pages.ArticleWriter());
const ArticleReader = routePage(() => pages.ArticleReader());
const CreateProjectPage = routePage(() => pages.CreateProjectPage());
const ProjectPage = routePage(() => pages.ProjectPage());
const HomePage = routePage(() => pages.HomePage());
const ProfilePage = routePage(() => pages.ProfilePage());
const PostANDComment = routePage(() => pages.PostANDComment());
const Settings = routePage(() => pages.Settings());
const ChatPage = routePage(() => pages.ChatPage());
const BaseExplore = routePage(() => pages.BaseExplore());
const Notifications = routePage(() => pages.Notifications());
const NotFound = routePage(() => pages.NotFound());
const MaximizeContainer = routePage(() => pages.MaximizeContainer());
const Achievements = routePage(() => pages.Achievements());

function readerId(location) {
    const id = location && matchPath("/Articles/:id", location.pathname)?.params.id;
    return id?.toLowerCase() === "new" ? undefined : id;
}

export default function AnimateRoute({location}) {
    const background = location.state?.background;
    const reading = readerId(location);
    const articleId = reading || readerId(background);

    const viewer = UnivuUserInfo(s=>s.userInfo?.user_id);
    const onChat = /^\/chat\/?$/i.test((background || location).pathname);
    const [started, start] = useState(null);
    useEffect(()=>{if(onChat) start(viewer);},[onChat,viewer]);
    
    
    return(
        <PostActionProvider>
            {(onChat || (viewer && started === viewer)) && (
                <div className="routeContainer " hidden={!onChat}>
                    <ErrorBoundary resetKey="/Chat">
                        <Suspense fallback={<ChatWait/>}>
                            <ChatPage key={viewer} viewer={viewer} visible={onChat && !background}/>
                        </Suspense>
                    </ErrorBoundary>
                </div>
            )}
         {!onChat && (!articleId || (reading && background)) && <div className='routeContainer' inert={!!reading}>
                  <PageTransition location={background || location} key={(background || location).pathname} >
                    <Routes location={background || location}>
                        <Route path='/' element={<Suspense fallback={<HomeSkeleton/>}>
                            <HomePage trackWatches={!background} />
                        </Suspense>} />

                        <Route path="/Notifications" element={<Suspense fallback={<NotificationWait/>}>
                            <Notifications />
                        </Suspense>} />
                        <Route path="/Create/new_post" element={<Suspense fallback={<Rows/>}><CreatePostContainer /></Suspense>} />

                        <Route path='/Lab/:username?' element={<Suspense fallback={<ProfileWait/>}>
                            <ProfilePage/>
                        </Suspense>} />

                        <Route path='/post/:pID' element={<Suspense fallback={<POSTSkeloten/>}>
                            <PostANDComment trackWatches={!background} />
                        </Suspense>} />

                        <Route path="/Network" element={<Suspense fallback={<Rows/>}><Network /></Suspense>} />
                        <Route path="/Events/:id?" element={<Suspense fallback={<Rows/>}><Events /></Suspense>} />
                        <Route path="/Articles" element={<Suspense fallback={<ArticleListWait/>}><Articles /></Suspense>} />
                        <Route path="/Articles/new" element={<Suspense fallback={<Rows/>}><ArticleWriter /></Suspense>} />
                        <Route path="/projects/new" element={<Suspense fallback={<POSTSkeloten/>}>
                            <CreateProjectPage />
                        </Suspense>} />
                        <Route path="/project/:id/*" element={<Suspense fallback={<POSTSkeloten/>}>
                            <ProjectPage trackWatches={!background} />
                        </Suspense>} />
                        <Route path="/Settings" element={<Suspense fallback={<SettingsWait/>}><Settings/></Suspense>} />
                        <Route path='/Explore' element={<Suspense fallback={<ExplorSkel/>}>
                            <BaseExplore/>
                        </Suspense>} />

                        <Route path='/suggestion/:post_id' element={<Suspense fallback={<HomeSkeleton/>}>
                            <BaseSuggestion/>
                        </Suspense>} />

                        
                        <Route path="/Achievements/:username?" element={<Suspense fallback={<AchievementWait/>}>
                            <Achievements />
                        </Suspense>} />
                        <Route path='*' element={<Suspense fallback={<Rows/>}>
                            <NotFound/>
                        </Suspense>} />
                    </Routes>
                </PageTransition>
            </div>}
            {articleId && <Routes location={reading ? location : background}>
                <Route path="/Articles/:id" element={
                    <ErrorBoundary resetKey={"/Articles/"+articleId}>
                        <Suspense fallback={<ReaderWait/>}>
                            <ArticleReader key={articleId}/>
                        </Suspense>
                    </ErrorBoundary>
                }/>
            </Routes>}
            {background && !reading &&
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
