export const $ = (id) => document.getElementById(id);

// True on a phone, where the blocks and the 3D view are separate tabs. The same limits are in the CSS files.
export const onPhone = () => matchMedia("(max-width: 699px), (max-width: 950px) and (max-height: 500px)").matches;
