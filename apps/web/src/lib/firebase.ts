import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { doc, getFirestore, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
function app() {
  return (
    getApps()[0] ??
    initializeApp({
      projectId,
      authDomain: projectId + '.firebaseapp.com',
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    })
  );
}
export const auth = () => getAuth(app());
export async function token() {
  const service = auth();
  await service.authStateReady();
  return service.currentUser?.emailVerified ? service.currentUser.getIdToken() : null;
}
export async function submitFirebase(
  mode: string,
  data: { name: string; email: string; password: string; technician: boolean },
) {
  const service = auth();
  if (mode === 'forgot-password') {
    await sendPasswordResetEmail(service, data.email);
    return 'If your account exists, check your email for a reset link.';
  }
  if (mode === 'reset-password')
    throw Error('Open the reset link in your Firebase email to choose a password.');
  const create = mode === 'signup';
  const { user } = await (create ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(
    service,
    data.email,
    data.password,
  );
  if (!user.emailVerified) {
    try {
      const ref = doc(getFirestore(app()), 'registrations', user.uid);
      if (create || !(await getDoc(ref)).exists()) {
        await setDoc(ref, {
          name: create ? data.name : 'FixoWise user',
          technician: create && !!data.technician,
        });
      }
      await sendEmailVerification(user);
      return 'Check your email for a verification link, then sign in. Check spam if it is missing.';
    } finally {
      await signOut(service);
    }
  }
  return '';
}
const marker = (uid: string) => doc(getFirestore(app()), 'updates', uid);
export async function signal() {
  const user = auth().currentUser;
  if (user?.emailVerified) await setDoc(marker(user.uid), { changedAt: serverTimestamp() });
}
export function subscribe(refresh: () => void) {
  let stop: (() => void) | undefined;
  const off = onAuthStateChanged(auth(), (user) => {
    stop?.();
    if (user?.emailVerified)
      stop = onSnapshot(
        marker(user.uid),
        (snap) => {
          if (!snap.metadata.hasPendingWrites) refresh();
        },
        () => {
          /* polling remains active */
        },
      );
  });
  return () => {
    off();
    stop?.();
  };
}
