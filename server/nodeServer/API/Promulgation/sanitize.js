import createDOMPurify from 'isomorphic-dompurify';
import { JSDOM } from 'jsdom';

const DOMpurify = createDOMPurify(new JSDOM('').window);

export const sanitize = (str) => DOMpurify.sanitize(str);
