import { connectNotifications } from "../Page/Notification/notifications";
import { applyFollow } from "../lib/follow";
import { useEffect } from "react";

export default function useSocketManager(socket, uID) {
  useEffect(() => {
    if (!uID) return;

    socket.on("followChanged", applyFollow);
    const stopNotifications = connectNotifications(socket, uID);
    socket.connect();

    return () => {
      stopNotifications();
      socket.off("followChanged", applyFollow);
      socket.disconnect();
    };
  }, [uID, socket]);
}