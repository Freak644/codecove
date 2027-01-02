export default function useRouteCheck(pathname) {
    return /^\/(?:checkInfo|resetPassword)\/[^/]+\/?$|^\/(?:userfound|guardian|complete-signup)\/?$/i.test(pathname);
}
