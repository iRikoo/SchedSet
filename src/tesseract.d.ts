/** The build for browsers, which the package has no types for */
declare module 'tesseract.js/dist/tesseract.esm.min.js' {
	const tesseract: typeof import('tesseract.js');
	export default tesseract;
}
