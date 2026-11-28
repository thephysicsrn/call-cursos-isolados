import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from './firebaseClient.js';

function mapAuthError(code) {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos. Se acabou de pagar, use "Primeiro acesso ou esqueci minha senha".';
    case 'auth/invalid-email':
      return 'Informe um e-mail válido.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
    default:
      return 'Não foi possível autenticar agora. Tente novamente em instantes.';
  }
}

function formatDateBr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR');
}

document.addEventListener('DOMContentLoaded', () => {
  const loadingSection = document.getElementById('aluno-loading');
  const authSection = document.getElementById('aluno-auth-section');
  const dashboardSection = document.getElementById('aluno-dashboard');

  const form = document.getElementById('aluno-login-form');
  const emailInput = document.getElementById('aluno-email');
  const passwordGroup = document.getElementById('aluno-password-group');
  const passwordInput = document.getElementById('aluno-password');
  const submitBtn = document.getElementById('aluno-submit-btn');
  const feedbackBox = document.getElementById('aluno-auth-feedback');
  const toggleResetBtn = document.getElementById('aluno-toggle-reset');

  const accessBadge = document.getElementById('aluno-access-badge');
  const greetingEl = document.getElementById('aluno-greeting');
  const metaEl = document.getElementById('aluno-meta');
  const logoutBtn = document.getElementById('aluno-logout-btn');
  const lockedNotice = document.getElementById('aluno-locked-notice');
  const modulesGrid = document.getElementById('aluno-modules-grid');
  const enrollmentsBox = document.getElementById('aluno-enrollments-box');
  const enrollmentsList = document.getElementById('aluno-enrollments-list');

  let resetMode = false;

  function showFeedback(message, type = 'error') {
    feedbackBox.textContent = message;
    feedbackBox.className = `aluno-feedback ${type}`;
    feedbackBox.style.display = 'block';
  }

  function clearFeedback() {
    feedbackBox.style.display = 'none';
    feedbackBox.textContent = '';
  }

  toggleResetBtn.addEventListener('click', () => {
    resetMode = !resetMode;
    clearFeedback();
    if (resetMode) {
      passwordGroup.style.display = 'none';
      passwordInput.required = false;
      submitBtn.querySelector('span').textContent = 'Enviar link para criar/redefinir senha';
      toggleResetBtn.textContent = 'Voltar para login com senha';
    } else {
      passwordGroup.style.display = 'flex';
      passwordInput.required = true;
      submitBtn.querySelector('span').textContent = 'Entrar na plataforma';
      toggleResetBtn.textContent = 'Primeiro acesso ou esqueci minha senha';
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFeedback();

    const email = emailInput.value.trim().toLowerCase();
    if (!email) {
      showFeedback('Informe seu e-mail.');
      return;
    }

    submitBtn.disabled = true;
    try {
      if (resetMode) {
        await sendPasswordResetEmail(auth, email, {
          url: `${window.location.origin}/aluno`,
        });
        showFeedback(
          'Enviamos um link para o seu e-mail. Abra sua caixa de entrada (ou spam) para criar sua senha e entrar.',
          'success'
        );
      } else {
        const password = passwordInput.value;
        if (!password) {
          showFeedback('Informe sua senha.');
          return;
        }
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      showFeedback(mapAuthError(err?.code));
    } finally {
      submitBtn.disabled = false;
    }
  });

  logoutBtn.addEventListener('click', () => {
    signOut(auth);
  });

  async function loadStudentDashboard(user) {
    let profile = null;
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        profile = snap.data();
      }
    } catch {
      profile = null;
    }

    const name = profile?.name || user.displayName || 'Aluno(a)';
    const firstName = String(name).trim().split(/\s+/)[0];
    greetingEl.textContent = `Olá, ${firstName}!`;

    const hasAccess = Boolean(profile?.accessActive);
    if (hasAccess) {
      accessBadge.textContent = 'Acesso Liberado • Turma 2026/2027';
      accessBadge.classList.add('active');
      const expiresText = profile?.accessExpiresAt
        ? ` • Válido até ${formatDateBr(profile.accessExpiresAt)}`
        : '';
      metaEl.textContent = `${user.email}${expiresText}`;
      lockedNotice.style.display = 'none';
      modulesGrid.style.display = 'grid';
    } else {
      accessBadge.textContent = 'Acesso Pendente';
      accessBadge.classList.remove('active');
      metaEl.textContent = user.email;
      lockedNotice.style.display = 'block';
      modulesGrid.style.display = 'none';
    }

    try {
      const q = query(collection(db, 'enrollments'), where('studentUid', '==', user.uid));
      const querySnap = await getDocs(q);
      if (!querySnap.empty) {
        enrollmentsList.innerHTML = '';
        querySnap.forEach((item) => {
          const d = item.data();
          const row = document.createElement('div');
          row.className = 'aluno-enrollment-row';
          const code = document.createElement('strong');
          code.textContent = d.externalReference || item.id;
          const status = document.createElement('span');
          status.textContent = `${d.billingType || ''} • ${d.paid ? 'Confirmado' : d.status || 'Pendente'}`;
          row.appendChild(code);
          row.appendChild(status);
          enrollmentsList.appendChild(row);
        });
        enrollmentsBox.style.display = 'block';
      } else {
        enrollmentsBox.style.display = 'none';
      }
    } catch {
      enrollmentsBox.style.display = 'none';
    }
  }

  onAuthStateChanged(auth, async (user) => {
    loadingSection.style.display = 'none';
    if (user) {
      authSection.style.display = 'none';
      dashboardSection.style.display = 'block';
      await loadStudentDashboard(user);
    } else {
      dashboardSection.style.display = 'none';
      authSection.style.display = 'block';
    }
  });
});
