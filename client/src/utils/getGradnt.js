import { useThemeStore } from "../lib/toggleTheme";

const getColor = () => {
    let crntTheme = useThemeStore(state => state.theme);

    switch (crntTheme) {
        case "dark-white":
            return "from-[#f8fafc] via-[#c4b5fd] to-[#7dd3fc]";

        case "dark-yellow":
            return "from-[#fef08a] via-[#facc15] to-[#fb7185]";

        default:
            return "from-[#bef264] via-[#34d399] to-[#22d3ee]";
    }
};

const getGradientColors = () => {
    const crntTheme = useThemeStore(state => state.theme);

    switch (crntTheme) {
        case "dark-white":
            return [
                "#f8fafc", // Pearl white
                "#c4b5fd", // Lavender
                "#7dd3fc", // Ice blue
            ];

        case "dark-yellow":
            return [
                "#fef08a", // Lemon
                "#facc15", // Gold
                "#fb7185", // Coral
            ];

        default:
            return [
                "#bef264", // Lime
                "#34d399", // Mint
                "#22d3ee", // Electric cyan
            ];
    }
};

export { getColor, getGradientColors };