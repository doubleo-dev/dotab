/**
 * The file viewer: a bar, keys, wheel and fingers over a document a program draws. Plain elements
 * without React, a script and a sheet (`dotab/styles/viewer.css`) of their own, so that a page that
 * holds a viewer alone, in a sandboxed frame say, loads nothing else of the desk.
 */
export { mountViewer, ViewerRefusal } from './shell.ts';
export type { ElementDocument, MediaDocument, PagedDocument, ViewerDocument, ViewerDrawing, ViewerHandle, ViewerOptions, ViewerRefusalReason, ViewerStands } from './shell.ts';
export { DEFAULT_VIEWER_LOOK, isViewerCommand, readViewerLook } from './model.ts';
export type { ViewerCommand, ViewerLook, ViewerMode, ViewerPageSize, ViewerShown, ViewerZoom } from './model.ts';
export { viewerLabelsFor } from '../locales/viewer.ts';
export type { ViewerLabels } from '../locales/viewer.ts';
