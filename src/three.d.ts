// three is loaded lazily for the tap-to-load 3D viewer; its surface used
// here is small and verified in the preview journey. Avoids pulling the
// full @types/three tree for one dynamic import.
declare module "three";
