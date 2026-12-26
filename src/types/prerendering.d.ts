interface Document {
  /** True while the page is being prepared before the click (speculation rules). */
  readonly prerendering?: boolean;
}
