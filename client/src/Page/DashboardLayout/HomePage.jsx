import { avatarSrc } from "../../utils/avatar.js";
import { lazy, Suspense, useCallback, useRef, useState } from 'react';
const NewsComp = lazy(()=> import("./miniCom/newsTech"));
import { UnivuUserInfo } from '../../lib/basicUserinfo';
const ChartsEL = lazy(()=>import("./miniCom/miniCharts"))
import { toggleSlider } from '../../lib/tabToggle';
import CompAnim from '../../assets/animations/compAnimation'; 
import PostFeedMGMT from "./postFeed";
import { useCursorPages } from "./useCursorPages";
import PostSkeleton from "./skeleton/postSkeleton";
import { toast } from 'react-toastify';
const NotificaitonMini = lazy(()=>import("../Notification/Components/notificationFeed"));
import axios from 'axios';
import { Link } from "react-router-dom";
import NotificationSkeleton from '../Notification/notiSkel';
async function requestNotificationPermission() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  if (await Notification.requestPermission() === "granted") {
    new Notification("EchoNexy", {
      body: "Notifications are now enabled🎉",
      icon: "https://i.postimg.cc/L4kDbPrj/favicon.png",
    });
  }
}

export default function HomePage({ trackWatches }) {
  const [posts, setPosts] = useState([]);
  const seenIDs = useRef(new Set());
  const userInfo = UnivuUserInfo(state => state.userInfo);
  const crntTab = toggleSlider(state => state.isMiniTab);
  const toggleMiniTab = toggleSlider(state => state.toggleMiniTab);

  const readPage = useCallback(async (cursor, signal) => {
    const { data, status } = await axios.get("/myServer/readPost/getPost", {
      params: cursor == null ? {} : { cursorPost_sr: cursor },
      signal,
      validateStatus: status => status === 200 || status === 404,
    });
    if (signal.aborted || (status === 404 && data.count === 0)) return null;
    if (!Array.isArray(data.post)) throw new Error(data.err || "Could not load posts");
    const incoming = [];
    for (const post of data.post) {
      if (seenIDs.current.has(post.post_id)) continue;
      seenIDs.current.add(post.post_id);
      incoming.push(post);
    }
    if (incoming.length) setPosts(previous => [...previous, ...incoming]);
    if (cursor == null) requestNotificationPermission().catch(error => toast.error(error.message));
    return data.hasMore ? data.cursorObj?.cursorPost_sr : null;
  }, []);

  const paging = useCursorPages(readPage);
  const updatePost = useCallback((id, changes) => {
    setPosts(items => changes === null ? items.filter(item => item.post_id !== id)
      : items.map(item => item.post_id === id ? { ...item, ...changes } : item));
  }, []);
    return (
      <div className="underTaker no-copy">
        <div className="leftHome h-full w-full flex-1 lg:flex-2 flex items-center justify-center flex-wrap">
          {paging.status === "initial" ? <PostSkeleton /> :
            <PostFeedMGMT posts={posts} onUpdate={updatePost} paging={paging} trackWatches={trackWatches} />}
        </div>

        <div className="rightHome flex-1 h-full mr-5 p-2 bg-linear-to-br
                from-blue-800/10 via-transparent to-transparent border border-cyan-500/20 
                hover:bg-size-[200%_200%] gap-2.5 relative rounded-lg
                shadow-[0_0_10px_rgba(0,255,255,0.1)] backdrop-blur-md">
            <div className="h-1/10 w-full p-3 flex items-center justify-start flex-row gap-2.5 text-skin-text overflow-hidden">
                <div className="h-10 w-10 border rounded-full flex items-center justify-center overflow-hidden">
                  <img src={Object.keys(userInfo).length > 0 ? avatarSrc(userInfo.avatar) : null} alt="" />  
                </div>            
                <p>{userInfo.username || "username"}</p>
                <div
                className='ml-5 mainSwitchBtn flex items-center outline-0 border-0 text-blue-600 font-bold text-[14px]
                cursor-pointer hover:text-blue-400 relative'>Switch
                 <div className="miniDropSwitch">
                  <button onClick={()=>toggleMiniTab("charts")}>📈</button>
                  <button onClick={()=>toggleMiniTab("news")}>🗞️</button>
                  <Link to="/Chat" aria-label="Open messages">💬</Link>
                </div>
                </div>
            </div>
            <CompAnim
            className="flex items-center justify-center h-9/10 w-full p-1 flex-wrap"
            key={
              crntTab.news ? "news" :
              crntTab.charts ? "charts" :
              crntTab.message ? "msg" : 
              crntTab.noti ? "noti" : "none"
            } >
              {crntTab.noti && <Suspense fallback={<NotificationSkeleton/>}>
                    <NotificaitonMini/>
                </Suspense>}
              {crntTab.news && <Suspense fallback={null}>
                  <NewsComp/>
                </Suspense>}
              {crntTab.charts && <Suspense fallback={null}>
                    <ChartsEL/>
                </Suspense>}
              {crntTab.message && <Link to="/Chat">Open messages</Link>}

            </CompAnim>
        </div>
      </div>
    );
}