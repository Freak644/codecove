import { useEffect } from "react";

export default function useSocketManager(socket, uID) {
  useEffect(() => {
    if (!uID) return;

    socket.connect();

    return () => {
      socket.disconnect();
    };
  }, [uID, socket]);
}