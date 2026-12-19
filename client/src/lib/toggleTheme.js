import {create} from 'zustand';
export const useThemeStore = create((set)=>({
    theme:"Light",
    toggleTheme: (inp) =>
        set((state)=>{
            const newTheme =  inp;
            localStorage.setItem("theme",newTheme)
            document.documentElement.setAttribute("data-theme",newTheme);
            return {theme:newTheme};
        }),
}));

export const mngCrop = create((set, get) => ({
    fileURL: null,
    finalIMG: null,
    cropLoading: false,
    setURL(url) {
        const previous = get().fileURL;
        if (previous === url) return;
        if (previous?.startsWith("blob:")) URL.revokeObjectURL(previous);
        set({ fileURL: url, cropLoading: Boolean(url) });
    },
    cropReady(url) {
        if (get().fileURL === url) set({ cropLoading: false });
    },
    setIMG: file => set({ finalIMG: file }),
}));

export const toggleABMenu = create((set)=>({
    isMenuToggling:false,
    toggleMenu: (val) =>
        set(() => ({
        isMenuToggling: val,
        })),
}))