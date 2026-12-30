export default function useRouteCheck(pathname) {
    return /^\/(?:checkInfo|resetPassword)\/[^/]+\/?$|^\/userfound\/?$/i.test(pathname);
}
