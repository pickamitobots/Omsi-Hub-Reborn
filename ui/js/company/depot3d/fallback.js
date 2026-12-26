// A failed native mesh is not a failed depot: downgrade in bounded steps.
export const MODES = ['native', 'classic', 'plain'];
export function nextDepotMode(mode) {
  const i=MODES.indexOf(mode);
  return i>=0&&i<MODES.length-1 ? MODES[i+1] : null;
}

// Dependency injection keeps the policy testable independently of the WebView/GPU.
export async function preferredSkin(mode, loadNative, loadClassic) {
  if(mode==='plain')return null;
  if(mode==='classic')return {...await loadClassic(),kind:'classic'};
  try {return {model:await loadNative(),kind:'native'};}
  catch(nativeError) {
    try {return {...await loadClassic(),kind:'classic',nativeError:String(nativeError?.message||nativeError)};}
    catch(classicError){throw new Error(`Native: ${nativeError?.message||nativeError}; classic: ${classicError?.message||classicError}`);}
  }
}
