import { connectNotifications } from "../Page/Notification/notifications";
import { univPostStore } from "../lib/basicUserinfo";
import { applyFollow } from "../lib/follow";
import { useEffect } from "react";

export default function useSocketManager(socket, uID) {
  useEffect(() => {
    if (!uID) return;

    function invalidate(id) {
      const store = univPostStore.getState();
      if (store.postsById[id]) store.removePost(id);
      window.dispatchEvent(new CustomEvent("invalidateContent", { detail: id }));
    }
    socket.on("invalidateContent", invalidate);
    socket.on("followChanged", applyFollow);
    const stopNotifications = connectNotifications(socket, uID);
    socket.connect();

    return () => {
      stopNotifications();
      socket.off("invalidateContent", invalidate);
      socket.off("followChanged", applyFollow);
      socket.disconnect();
    };
  }, [uID, socket]);
}