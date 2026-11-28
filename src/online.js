/**
 * CaLL Online - Interactive Frontend Logic
 * Gerenciamento de abas da plataforma, simulações, áudio, acordeões e checkout
 */

import { initCheckout } from './checkout.js';

document.addEventListener('DOMContentLoaded', () => {
  initCheckout();
  // 1. Interactive Tabs in Platform Showcase ("Do primeiro dia até a sua aprovação")
  const tabButtons = document.querySelectorAll('.platform-tab-item');
  const tabPanels = document.querySelectorAll('.tab-panel-view');

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-tab');
      
      // Remove active from all tabs
      tabButtons.forEach(b => b.classList.remove('active'));
      tabPanels.forEach(p => p.classList.remove('active'));

      // Set current active
      btn.classList.add('active');
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) {
        targetPanel.classList.add('active');
      }
    });
  });

  // 2. Audio Player Simulation in Tab 2 (Correction Audio)
  const audioPlayBtn = document.getElementById('btn-play-audio-sim');
  const audioBars = document.querySelectorAll('.audio-bar');
  let isPlaying = false;

  if (audioPlayBtn) {
    audioPlayBtn.addEventListener('click', () => {
      isPlaying = !isPlaying;
      if (isPlaying) {
        audioPlayBtn.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="4" width="4" height="16"></rect>
            <rect x="14" y="4" width="4" height="16"></rect>
          </svg>
        `;
        audioBars.forEach(bar => bar.style.animationPlayState = 'running');
      } else {
        audioPlayBtn.innerHTML = `
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
        `;
        audioBars.forEach(bar => bar.style.animationPlayState = 'paused');
      }
    });
  }

  // 3. Lock In Interactive Mini-Quiz in Tab 4
  const lockinOptions = document.querySelectorAll('.lockin-option-item');
  const timeButtons = document.querySelectorAll('.time-btn');
  const quizAnswers = document.querySelectorAll('.quiz-alt-btn');
  const quizFeedback = document.getElementById('lockin-quiz-feedback');

  lockinOptions.forEach(opt => {
    opt.addEventListener('click', () => {
      lockinOptions.forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
    });
  });

  timeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      timeButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  quizAnswers.forEach(btn => {
    btn.addEventListener('click', () => {
      const isCorrect = btn.getAttribute('data-correct') === 'true';
      quizAnswers.forEach(b => {
        b.classList.remove('correct', 'incorrect');
        b.style.pointerEvents = 'none';
      });

      if (isCorrect) {
        btn.classList.add('correct');
        btn.style.background = 'rgba(41, 217, 194, 0.25)';
        btn.style.borderColor = '#29D9C2';
        btn.style.color = '#FFFFFF';
        if (quizFeedback) {
          quizFeedback.innerHTML = `
            <div style="margin-top:12px; padding:10px 14px; background:rgba(41, 217, 194, 0.15); border:1px solid #29D9C2; border-radius:8px; font-size:0.82rem; color:#E2E8F0;">
              <strong style="color:#29D9C2;">✓ Excelente raciocínio!</strong> Você identificou o valor argumentativo do conectivo sem cair no distrator da banca. +10 pts no streak de hoje!
            </div>
          `;
        }
      } else {
        btn.classList.add('incorrect');
        btn.style.background = 'rgba(239, 68, 68, 0.25)';
        btn.style.borderColor = '#EF4444';
        if (quizFeedback) {
          quizFeedback.innerHTML = `
            <div style="margin-top:12px; padding:10px 14px; background:rgba(239, 68, 68, 0.15); border:1px solid #EF4444; border-radius:8px; font-size:0.82rem; color:#E2E8F0;">
              <strong style="color:#EF4444;">Atenção ao distrator:</strong> Essa alternativa confunde o sentido de oposição com causa. O gabarito correto era a alternativa B.
            </div>
          `;
        }
      }
    });
  });

  // 4. FAQ Accordion Toggle
  const faqItems = document.querySelectorAll('.faq-card-item');
  faqItems.forEach(item => {
    const btn = item.querySelector('.faq-question-btn');
    if (btn) {
      btn.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        // Close other items for single-open behavior
        faqItems.forEach(other => other.classList.remove('open'));
        if (!isOpen) {
          item.classList.add('open');
        }
      });
    }
  });

  // 5. Mobile Navigation Menu Toggle
  const hamburger = document.getElementById('mobile-hamburger');
  const mobileDrawer = document.getElementById('mobile-nav-drawer');
  const closeDrawer = document.getElementById('close-mobile-nav');

  if (hamburger && mobileDrawer) {
    hamburger.addEventListener('click', () => {
      mobileDrawer.classList.toggle('active');
    });
  }

  if (closeDrawer && mobileDrawer) {
    closeDrawer.addEventListener('click', () => {
      mobileDrawer.classList.remove('active');
    });
  }

  // Close mobile drawer when clicking a link
  const drawerLinks = document.querySelectorAll('.mobile-drawer-link');
  drawerLinks.forEach(link => {
    link.addEventListener('click', () => {
      if (mobileDrawer) mobileDrawer.classList.remove('active');
    });
  });

  // 6. Smooth Scroll for all internal anchor links
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
      const target = document.querySelector(this.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
      }
    });
  });

  // 7. Professor Video Cards Logic (Manual Play, Sound Toggle, Auto Pause other)
  const videoHeaders = document.querySelectorAll('.prof-video-header');

  videoHeaders.forEach(header => {
    const video = header.querySelector('.prof-video-element');
    const soundBtn = header.querySelector('.prof-sound-toggle-btn');
    const soundOffIcon = soundBtn?.querySelector('.icon-sound-off');
    const soundOnIcon = soundBtn?.querySelector('.icon-sound-on');
    const soundLabel = soundBtn?.querySelector('.sound-label');
    const progressFill = header.querySelector('.prof-progress-fill');
    const playBtn = header.querySelector('.prof-center-play-btn');

    if (!video) return;

    // Start in paused state
    header.classList.add('is-paused');
    header.classList.remove('is-playing');

    const setSoundUI = (isMuted) => {
      if (!soundBtn) return;
      if (isMuted) {
        soundBtn.classList.remove('unmuted');
        if (soundOffIcon) soundOffIcon.style.display = 'block';
        if (soundOnIcon) soundOnIcon.style.display = 'none';
        if (soundLabel) soundLabel.textContent = 'Ativar som';
      } else {
        soundBtn.classList.add('unmuted');
        if (soundOffIcon) soundOffIcon.style.display = 'none';
        if (soundOnIcon) soundOnIcon.style.display = 'block';
        if (soundLabel) soundLabel.textContent = 'Som ativado';
      }
    };

    const updatePlayBtnIcon = (isPlaying) => {
      if (!playBtn) return;
      if (isPlaying) {
        playBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>';
        playBtn.setAttribute('aria-label', 'Pausar vídeo');
      } else {
        playBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
        playBtn.setAttribute('aria-label', 'Iniciar vídeo');
      }
    };

    const playVideo = () => {
      // Pause any other playing video first to avoid audio clash
      document.querySelectorAll('.prof-video-element').forEach(other => {
        if (other !== video && !other.paused) {
          other.pause();
          const otherHeader = other.closest('.prof-video-header');
          if (otherHeader) {
            otherHeader.classList.remove('is-playing');
            otherHeader.classList.add('is-paused');
            const otherPlayBtn = otherHeader.querySelector('.prof-center-play-btn');
            if (otherPlayBtn) {
              otherPlayBtn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
              otherPlayBtn.setAttribute('aria-label', 'Iniciar vídeo');
            }
          }
        }
      });

      // User initiated play: enable audio by default
      video.muted = false;
      setSoundUI(false);

      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          header.classList.add('is-playing');
          header.classList.remove('is-paused');
          updatePlayBtnIcon(true);
        }).catch(() => {
          // Fallback if browser policies restrict unmuted autoplay
          video.muted = true;
          setSoundUI(true);
          video.play().then(() => {
            header.classList.add('is-playing');
            header.classList.remove('is-paused');
            updatePlayBtnIcon(true);
          });
        });
      }
    };

    const pauseVideo = () => {
      video.pause();
      header.classList.remove('is-playing');
      header.classList.add('is-paused');
      updatePlayBtnIcon(false);
    };

    // Toggle play/pause on card or play button click
    header.addEventListener('click', (e) => {
      if (e.target.closest('.prof-sound-toggle-btn')) return;
      if (video.paused) {
        playVideo();
      } else {
        pauseVideo();
      }
    });

    // Sound toggle button click
    if (soundBtn) {
      soundBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (video.muted) {
          video.muted = false;
          setSoundUI(false);
          if (video.paused) playVideo();
        } else {
          video.muted = true;
          setSoundUI(true);
        }
      });
    }

    // Update progress bar
    video.addEventListener('timeupdate', () => {
      if (progressFill && video.duration) {
        const percent = (video.currentTime / video.duration) * 100;
        progressFill.style.width = percent + '%';
      }
    });

    // When video ends
    video.addEventListener('ended', () => {
      header.classList.remove('is-playing');
      header.classList.add('is-paused');
      updatePlayBtnIcon(false);
      video.currentTime = 0;
      if (progressFill) progressFill.style.width = '0%';
    });

    video.addEventListener('play', () => {
      header.classList.add('is-playing');
      header.classList.remove('is-paused');
      updatePlayBtnIcon(true);
    });

    video.addEventListener('pause', () => {
      header.classList.remove('is-playing');
      header.classList.add('is-paused');
      updatePlayBtnIcon(false);
    });
  });
});
