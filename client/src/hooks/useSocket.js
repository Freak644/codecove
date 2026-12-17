import { applyFollow } from "../lib/follow";
import { useEffect } from "react";

export default function useSocketManager(socket, uID) {
  useEffect(() => {
    if (!uID) return;

    socket.on("followChanged", applyFollow);
    socket.connect();

    return () => {
      socket.off("followChanged", applyFollow);
      socket.disconnect();
    };
  }, [uID, socket]);
}