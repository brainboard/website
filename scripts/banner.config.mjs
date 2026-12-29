// Announcement banner shown above the nav on every page. This is the only file to edit:
// change a value and rebuild (`npm run build`).
export default {
  enabled: true, // on/off switch: false removes the banner (markup, styles and script) from every page
  // Words in [brackets] become links to `url`, words in **double asterisks** are bold.
  text: "We're building **[Nimzo]**, a cloud infrastructure factory with governance. **[Learn more]** ➡️",
  url: 'https://www.nimzo.com/?utm_source=brainboard&utm_medium=website&utm_campaign=nimzo_banner',
  plausibleEvent: 'Nimzo Banner Click',
  // localStorage key that remembers a dismissal. Use a new key for a new announcement,
  // otherwise people who closed the previous one won't see it.
  storageKey: 'bb-banner-dismissed:nimzo',
};
