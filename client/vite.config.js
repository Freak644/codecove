import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const publicRoots = ["./", "../server/shared/", "../node_modules/"].map(
    path => fileURLToPath(new URL(path, import.meta.url))
);
const excludedRoot = fileURLToPath(new URL("../admin/", import.meta.url));

// Direct Vite requests have no trusted upstream. Do not relay caller-supplied
// proxy headers over the same loopback interface as Nginx.
function stripForwardingHeaders(request) {
    for (const header of ["x-forwarded-for", "x-real-ip", "cf-connecting-ip", "forwarded", "x-forwarded-proto", "x-forwarded-host"]) {
        delete request.headers[header];
    }
}

// import react from "@vitejs/plugin-react";
export default defineConfig({
  
  plugins: [{
      name: "public-inputs",
      enforce: "pre",
      load(id) {
          if (id.startsWith(excludedRoot)) this.error("Outside the public build");
      }
  }],
  build: { sourcemap: false },
  optimizeDeps: { exclude: ["@wireapp/core-crypto"] },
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
    fs: { strict: true, allow: publicRoots },
    watch: { ignored: [excludedRoot + "**"] },
    host: "127.0.0.1",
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
            bypass: stripForwardingHeaders,
            rewrite: (path) => path.replace(/^\/myServer/, ""),
        },
    },
},
});
