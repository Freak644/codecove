import { defineConfig } from "vite";

// import react from "@vitejs/plugin-react";
export default defineConfig({
  
  plugins: [],
//   VitePWA:({
//     registerType: 'autoUpdate',
//     manifest:{
//   "name": "NullVain",
//   "short_name": "NV",
//   "description": "Fire in Vains",
//   "start_url": "/",
//   "display": "standalone",
//   "background_color": "#00f",
//   "theme_color": "#141338",
//   "icons": [
//     {
//       "src": "https://i.postimg.cc/L4kDbPrj/favicon.png",
//       "sizes": "192x192",
//       "type": "image/png"
//     },
//     {
//       "src": "https://i.postimg.cc/L4kDbPrj/favicon.png",
//       "sizes": "512x512",
//       "type": "image/png"
//     }
//   ]
// }
//   })
//   ,
server: {
    host: "172.17.0.1",
    port: 3221,
    strictPort: true,

    allowedHosts: [
        "warchilds.online",
        "www.warchilds.online",
        "nullvain.xyz",
        "www.nullvain.xyz"
    ],
    proxy: {
        "/myServer": {
            target: "http://127.0.0.1:3222",
            changeOrigin: true,
            ws: true,
            rewrite: (path) => path.replace(/^\/myServer/, ""),
        },
    },
},
});
