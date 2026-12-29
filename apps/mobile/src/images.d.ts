// Metro turns an image import into an asset the Image component takes as its source.
declare module '*.png' {
  const source: import('react-native').ImageSourcePropType;
  export default source;
}
