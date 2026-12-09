const wrap = (code) => (s) => `\x1b[${code}m${s}\x1b[0m`;
export const colors = {
  green:  wrap('32'),
  red:    wrap('31'),
  yellow: wrap('33'),
  cyan:   wrap('36'),
  dim:    wrap('2'),
  bold:   wrap('1'),
  gray:   wrap('90'),
};
