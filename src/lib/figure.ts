/** Give long column headings their own vertical lanes above the score grid. */
export function layoutFigure(svg: string): string {
  if (!svg.includes('aria-labelledby="versions-t"')) return svg;
  return svg.replace('viewBox="-2 -2 804 488"', 'viewBox="-2 -70 804 556"').replaceAll('rotate(-55)', 'rotate(-90)');
}
