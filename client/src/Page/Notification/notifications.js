import { create } from "zustand";

// The existing preview feed is shared by the dashboard and the mobile dock.
export const useNotifications = create(set => ({
    items: [
        { type: "Mention", isRead: false },
        { type: "Mention", isRead: true },
        { type: "Like", isRead: true },
        { type: "Comment", isRead: true },
        { type: "Follow", isRead: true },
        { type: "Like", isRead: false },
        { type: "Follow", isRead: false },
        { type: "Comment", isRead: false },
        { type: "Like", isRead: false },
        { type: "Follow", isRead: true },
        { type: "Comment", isRead: false },
        { type: "Like", isRead: true },
    ],
    markAllRead: () => set(state => ({
        items: state.items.map(item => ({ ...item, isRead: true })),
    })),
}));
