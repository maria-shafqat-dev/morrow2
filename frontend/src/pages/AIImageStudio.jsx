import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, BadgeCheck, Check, Download, Eye, FolderOpen, ImagePlus, LoaderCircle, Palette, Sparkles, Trash2, Type, Upload } from 'lucide-react';
import toastApi from 'react-hot-toast';
import api from '../api/axios';
import { ensureToken } from '../api/tokens';
import WorkspaceShell from '../components/WorkspaceShell';
import SocialPostPreview from '../components/SocialPostPreview';
import { Button } from '../components/ui';
import './AIImageStudio.css';

const DEFAULT_PROFILE = {
  brand_name: '',
  brand_voice: '',
  colors: ['#6D5DFC', '#49C8B5', '#F4C84A'],
  logo_url: null,
  include_text: false,
  typography_style: 'modern_sans',
};
const LOCAL_BRAND_PROFILE_KEY = 'morrow.image-studio.brand-profile.v1';
const CANVA_PENDING_IMAGE = 'morrow.canva.pending-image';
const POST_PENDING_IMAGE = 'morrow.image-studio.pending-post-image';
const LOCAL_LIBRARY_KEY = 'morrow.image-studio.library.v1';
const TYPOGRAPHY_OPTIONS = [
  { value: 'modern_sans', label: 'Modern Sans', detail: 'Clean & Tech', className: 'font-sans font-semibold' },
  { value: 'bold_display', label: 'Bold Display', detail: 'High-Impact Ads', className: 'font-sans font-black tracking-tight' },
  { value: 'elegant_serif', label: 'Elegant Serif', detail: 'Luxury & Editorial', className: 'font-serif italic' },
  { value: 'playful_rounded', label: 'Playful Rounded', detail: 'Friendly & Social', className: 'font-sans font-bold tracking-wide' },
];

const PROVIDER_LABELS = {
  pollinations: { name: 'Morrow Spark', detail: 'Fast concepts', description: 'Explore ideas quickly with expressive, social-ready visuals.' },
  gemini: { name: 'Morrow Plus', detail: 'Brand-guided', description: 'Create polished visuals guided by your brand and uploaded logo.' },
};

const CREATIVE_ENGINE_NAMES = { pollinations: 'Morrow Spark', gemini: 'Morrow Plus' };
const EXTERNAL_PROVIDER_NAME = /\b(?:Gemini|Google|Pollinations|OpenAI|Anthropic|Claude|Stability(?:\s+AI)?|Replicate|DALL[\s-]?E)\b/i;

function safeStudioMessage(message, fallback) {
  const text = typeof message === 'string' ? message.trim() : '';
  return text && !EXTERNAL_PROVIDER_NAME.test(text) ? text.replace(/^Morrow(?: Plus| Spark)?:\s*/i, '') : fallback;
}

function normalizeBrandProfile(value = {}) {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const rawColors = raw.colors ?? raw.brandColors;
  const colors = Array.isArray(rawColors)
    ? rawColors.filter((color) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)).slice(0, 3).map((color) => color.toUpperCase())
    : [];
  const rawStyle = raw.typography_style ?? raw.typographyStyle ?? DEFAULT_PROFILE.typography_style;
  const typographyStyle = String(rawStyle).trim().toLowerCase().replace(/[\s-]+/g, '_');
  const includeText = raw.include_text ?? raw.includeText ?? false;
  const logo = raw.logo_url ?? raw.logo ?? null;
  return {
    ...DEFAULT_PROFILE,
    brand_name: typeof (raw.brand_name ?? raw.brandName) === 'string' ? (raw.brand_name ?? raw.brandName) : '',
    brand_voice: typeof (raw.brand_voice ?? raw.brandVoice) === 'string' ? (raw.brand_voice ?? raw.brandVoice) : '',
    colors: colors.length ? colors : [...DEFAULT_PROFILE.colors],
    logo_url: typeof logo === 'string' ? logo : typeof logo?.url === 'string' ? logo.url : null,
    include_text: includeText === true || String(includeText).toLowerCase() === 'true',
    typography_style: TYPOGRAPHY_OPTIONS.some((option) => option.value === typographyStyle) ? typographyStyle : DEFAULT_PROFILE.typography_style,
  };
}

function isBrandProfile(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && (
    'brand_name' in value || 'brandName' in value || 'brand_voice' in value || 'brandVoice' in value ||
    'colors' in value || 'brandColors' in value || 'logo' in value || 'logo_url' in value
  );
}

function readLocalBrandProfile() {
  try {
    const keys = [LOCAL_BRAND_PROFILE_KEY];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && /brand|kit/i.test(key) && !keys.includes(key)) keys.push(key);
    }
    for (const key of keys) {
      const stored = localStorage.getItem(key);
      if (!stored) continue;
      let parsed;
      try {
        parsed = JSON.parse(stored);
      } catch (error) {
        console.warn(`Skipping invalid saved profile data in "${key}".`, error);
        continue;
      }
      const candidate = parsed?.brandProfile || parsed?.brandKit || parsed?.profile || parsed;
      if (isBrandProfile(candidate)) return normalizeBrandProfile(candidate);
    }
  } catch (error) {
    console.error('Could not read the saved local Brand Kit:', error);
  }
  return null;
}

function saveLocalBrandProfile(profile) {
  try {
    localStorage.setItem(LOCAL_BRAND_PROFILE_KEY, JSON.stringify(normalizeBrandProfile(profile)));
  } catch (error) {
    console.error('Could not cache the saved Brand Kit locally:', error);
  }
}

function isProviderConfigured(state) {
  return typeof state?.configured === 'boolean' ? state.configured : Boolean(state?.available);
}

function readLocalLibrary() {
  try {
    const stored = JSON.parse(localStorage.getItem(LOCAL_LIBRARY_KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch (error) {
    console.error('Could not read the local Image Library:', error);
    return [];
  }
}

function writeLocalLibrary(images) {
  localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(images));
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

export default function AIImageStudio({ user, onLogout }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [providers, setProviders] = useState({});
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [providerStatusError, setProviderStatusError] = useState('');
  const [provider, setProvider] = useState('pollinations');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [brandKitSaved, setBrandKitSaved] = useState(false);
  const [brandKitApplied, setBrandKitApplied] = useState(false);
  const [includeBrandKit, setIncludeBrandKit] = useState(true);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');
  const [suggestionRefreshKey, setSuggestionRefreshKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [logoDragging, setLogoDragging] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [canvaStatus, setCanvaStatus] = useState({ configured: false, connected: false });
  const [canvaBusy, setCanvaBusy] = useState(false);
  const [editUrl, setEditUrl] = useState('');
  const [outputUrl, setOutputUrl] = useState('');
  const [outputFile, setOutputFile] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [savingImage, setSavingImage] = useState(false);
  const [savedOutputId, setSavedOutputId] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [libraryImages, setLibraryImages] = useState([]);
  const [libraryCount, setLibraryCount] = useState(0);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [deleteAllConfirm, setDeleteAllConfirm] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const logoInput = useRef(null);
  const colors = profile.colors?.length ? profile.colors : DEFAULT_PROFILE.colors;
  const brandKitForced = provider === 'gemini';
  const shouldApplyBrandKit = includeBrandKit || brandKitForced;
  const toastBrand = provider === 'gemini' ? 'Morrow Plus' : provider === 'pollinations' ? 'Morrow Spark' : 'Morrow';
  const notifySuccess = (message) => toastApi.success(`${toastBrand}: ${safeStudioMessage(message, 'Your request is complete.')}`);
  const notifyError = (message, fallback = 'Unable to complete this action. Please try again.') => toastApi.error(`${toastBrand}: ${safeStudioMessage(message, fallback)}`);
  const toast = { success: notifySuccess, error: notifyError };

  const refreshLibrary = async () => {
    setLibraryLoading(true);
    const localImages = readLocalLibrary();
    try {
      const { data } = await api.get('/image-studio/images');
      const remoteImages = Array.isArray(data.images) ? data.images : [];
      setLibraryImages([...localImages, ...remoteImages].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      setLibraryCount((data.count || remoteImages.length) + localImages.length);
    } catch (error) {
      setLibraryImages(localImages);
      setLibraryCount(localImages.length);
      toast.error(error.response?.data?.detail || 'Could not load cloud Image Library images. Showing images saved on this device.');
    } finally {
      setLibraryLoading(false);
    }
  };

  useEffect(() => { refreshLibrary(); }, []);

  useEffect(() => {
    let cancelled = false;
    const loadSettings = async () => {
      const [brandResult, providerResult, canvaResult] = await Promise.allSettled([
        api.get('/image-studio/brand-profile'),
        api.get('/image-studio/providers'),
        api.get('/canva/status'),
      ]);
      if (cancelled) return;

      const localProfile = readLocalBrandProfile();
      if (brandResult.status === 'fulfilled') {
        const remoteProfile = brandResult.value.data || {};
        const normalizedRemote = normalizeBrandProfile(remoteProfile);
        const isSaved = Boolean(remoteProfile.is_saved);
        setProfile(isSaved || !localProfile ? normalizedRemote : localProfile);
        setBrandKitSaved(isSaved || Boolean(localProfile));
        if (isSaved) saveLocalBrandProfile(normalizedRemote);
      } else if (localProfile) {
        setProfile(localProfile);
        setBrandKitSaved(true);
        toast.error(brandResult.reason.response?.data?.detail || 'Loaded your local Brand Kit; cloud sync is unavailable.');
      } else {
        toast.error(brandResult.reason.response?.data?.detail || 'Could not load your saved Brand Kit.');
      }

      if (providerResult.status === 'fulfilled') {
        const loadedProviders = providerResult.value.data.providers || {};
        setProviders(loadedProviders);
        setProvidersLoaded(true);
        setProviderStatusError('');
        if (!loadedProviders.pollinations?.available && isProviderConfigured(loadedProviders.gemini)) {
          setProvider('gemini');
        }
      } else {
        setProviderStatusError(providerResult.reason.response?.data?.detail || 'Could not check image generation providers.');
        toast.error(providerResult.reason.response?.data?.detail || 'Could not check image generation providers.');
      }

      if (canvaResult.status === 'fulfilled') {
        setCanvaStatus(canvaResult.value.data || { configured: false, connected: false });
      } else {
        setCanvaStatus({ configured: false, connected: false });
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get('canva_connected') === 'true') toast.success('Canva is connected.');
      if (params.get('canva_connected') === 'false') toast.error('Canva connection could not be completed.');
      if (params.has('canva_connected')) {
        params.delete('canva_connected');
        params.delete('canva_error');
        const query = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
      }
    };
    loadSettings()
      .catch((error) => {
        if (!cancelled) toast.error(error.response?.data?.detail || 'Could not load Image Studio settings.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(CANVA_PENDING_IMAGE);
    if (!saved) return;
    try {
      const { dataUrl, name, type } = JSON.parse(saved);
      fetch(dataUrl)
        .then((response) => response.blob())
        .then((blob) => {
          const file = new File([blob], name, { type: type || blob.type || 'image/png' });
          setOutputFile(file);
          setOutputMeta({ prompt: '', provider, brandColors: [] });
          setSavedOutputId('');
          setOutputUrl(URL.createObjectURL(file));
          sessionStorage.removeItem(CANVA_PENDING_IMAGE);
        })
        .catch(() => sessionStorage.removeItem(CANVA_PENDING_IMAGE));
    } catch {
      sessionStorage.removeItem(CANVA_PENDING_IMAGE);
    }
  }, []);

  useEffect(() => () => {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
  }, [outputUrl]);

  const updateProfile = (patch) => {
    setProfile((current) => ({ ...current, ...patch }));
    setBrandKitSaved(false);
    setBrandKitApplied(false);
  };
  const updateColor = (index, value) => updateProfile({ colors: colors.map((color, i) => i === index ? value.toUpperCase() : color) });

  useEffect(() => {
    if (!brandKitSaved) {
      setSuggestions([]);
      setSuggestionError('');
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSuggestionLoading(true);
      setSuggestionError('');
      try {
        const { data } = await api.post('/image-studio/suggestions');
        if (!cancelled) setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      } catch (error) {
        if (!cancelled) {
          setSuggestions([]);
          setSuggestionError(error.response?.data?.detail || 'Could not load brand suggestions.');
        }
      } finally {
        if (!cancelled) setSuggestionLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [brandKitSaved, suggestionRefreshKey]);

  const saveBrandKit = async (event) => {
    event?.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put('/image-studio/brand-profile', {
        brand_name: profile.brand_name,
        brand_voice: profile.brand_voice,
        colors,
        include_text: profile.include_text,
        typography_style: profile.typography_style,
      });
      const savedProfile = { ...data.profile };
      delete savedProfile.is_saved;
      const normalized = normalizeBrandProfile(savedProfile);
      setProfile(normalized);
      saveLocalBrandProfile(normalized);
      setBrandKitSaved(true);
      setBrandKitApplied(false);
      toast.success('Brand kit saved.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not save your brand kit.');
    } finally {
      setSaving(false);
    }
  };

  const uploadLogoFile = async (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    try {
      const { data } = await api.post('/image-studio/logo', form);
      setProfile((current) => ({ ...current, logo_url: data.logo_url }));
      setBrandKitApplied(false);
      setSuggestionRefreshKey((current) => current + 1);
      toast.success('Logo uploaded.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not upload that logo.');
    } finally {
      setUploading(false);
    }
  };

  const uploadLogo = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    uploadLogoFile(file);
  };

  const dropLogo = (event) => {
    event.preventDefault();
    setLogoDragging(false);
    uploadLogoFile(event.dataTransfer.files?.[0]);
  };

  const removeLogo = async () => {
    try {
      await api.delete('/image-studio/logo');
      setProfile((current) => ({ ...current, logo_url: null }));
      setBrandKitApplied(false);
      setSuggestionRefreshKey((current) => current + 1);
      toast.success('Logo removed.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not remove the logo.');
    }
  };

  const saveToLibrary = async () => {
    if (!outputFile || savingImage || savedOutputId || deletingAll) return;
    const meta = outputMeta || { prompt: prompt.trim(), provider, brandColors: [] };
    setSavingImage(true);
    try {
      const form = new FormData();
      form.append('file', outputFile, outputFile.name || 'morrow-image.png');
      form.append('prompt', meta.prompt || 'Generated image');
      form.append('provider', meta.provider || provider);
      form.append('brand_colors', JSON.stringify(meta.brandColors || []));
      const { data } = await api.post('/image-studio/images', form);
      const image = data.image;
      setLibraryImages((current) => [image, ...current.filter((item) => item.id !== image.id)].slice(0, 100));
      setLibraryCount((current) => current + 1);
      setSavedOutputId(image.id);
      toast.success('Image saved to your library.');
    } catch (error) {
      try {
        const dataUrl = await fileToDataUrl(outputFile);
        const localImage = {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          url: dataUrl,
          prompt: meta.prompt || 'Generated image',
          provider: meta.provider || provider,
          brand_colors: meta.brandColors || [],
          created_at: new Date().toISOString(),
        };
        const localImages = [localImage, ...readLocalLibrary()].slice(0, 12);
        writeLocalLibrary(localImages);
        setLibraryImages((current) => [localImage, ...current.filter((item) => item.id !== localImage.id)].slice(0, 100));
        setLibraryCount((current) => current + 1);
        setSavedOutputId(localImage.id);
        toast.success('Saved on this device. Cloud sync is currently unavailable.');
      } catch (localError) {
        toast.error(localError.message || error.response?.data?.detail || 'Could not save this image.');
      }
    } finally {
      setSavingImage(false);
    }
  };

  const useImageInPost = (image) => {
    if (image.id && !image.id.startsWith('local-')) {
      navigate('/create', { state: { imageStudioImage: image } });
      return;
    }
    try {
      sessionStorage.setItem(POST_PENDING_IMAGE, JSON.stringify({
        url: image.url,
        prompt: image.prompt || '',
        provider: image.provider || '',
      }));
      navigate('/create', { state: { imageStudioSessionKey: POST_PENDING_IMAGE } });
    } catch (error) {
      toast.error(error.message || 'Could not prepare this image for your post.');
    }
  };

  const useCurrentImageInPost = async () => {
    if (!outputFile) return;
    if (savedOutputId && !savedOutputId.startsWith('local-')) {
      useImageInPost({
        id: savedOutputId,
        prompt: outputMeta?.prompt || prompt.trim(),
        provider: outputMeta?.provider || provider,
      });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(outputFile);
      useImageInPost({
        id: '',
        url: dataUrl,
        prompt: outputMeta?.prompt || prompt.trim(),
        provider: outputMeta?.provider || provider,
      });
    } catch (error) {
      toast.error(error.message || 'Could not prepare this image for your post.');
    }
  };

  const generate = async (event) => {
    event?.preventDefault?.();
    if (deletingAll) return;
    if (!prompt.trim()) return toast.error('Describe the image you want to create.');
    if (!ensureToken()) return;
    setGenerating(true);
    setBrandKitApplied(false);
    setEditUrl('');
    try {
      const { data: saved } = await api.put('/image-studio/brand-profile', {
        brand_name: profile.brand_name,
        brand_voice: profile.brand_voice,
        colors,
        include_text: profile.include_text,
        typography_style: profile.typography_style,
      });
      const savedProfile = { ...saved.profile };
      delete savedProfile.is_saved;
      const normalized = normalizeBrandProfile(savedProfile);
      setProfile(normalized);
      saveLocalBrandProfile(normalized);
      setBrandKitSaved(true);
      const form = new FormData();
      form.append('prompt', prompt.trim());
      form.append('provider', provider);
      form.append('apply_brand_kit', String(shouldApplyBrandKit));
      const result = await api.post('/image-studio/generate', form, { responseType: 'blob', timeout: 200000 });
      const file = new File([result.data], 'morrow-branded-image.png', { type: result.headers['content-type'] || 'image/png' });
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      setOutputFile(file);
      setOutputUrl(URL.createObjectURL(file));
      setOutputMeta({ prompt: prompt.trim(), provider, brandColors: shouldApplyBrandKit ? colors.slice(0, 3) : [] });
      setSavedOutputId('');
      setBrandKitApplied(shouldApplyBrandKit);
      toastApi.success('Morrow: Your visual is ready to use.');
    } catch (error) {
      if (error.response?.status === 429) {
        toastApi.error(`${toastBrand}: Image generation limit reached due to high demand. Please wait a moment and try again.`);
      } else {
        toastApi.error('Morrow: Unable to generate your image right now. Please try again.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const connectCanva = async () => {
    try {
      if (outputFile) {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(outputFile);
        });
        sessionStorage.setItem(CANVA_PENDING_IMAGE, JSON.stringify({ dataUrl, name: outputFile.name, type: outputFile.type }));
      }
      const { data } = await api.get('/canva/connect', { params: { return_to: '/image-studio' } });
      window.location.assign(data.auth_url);
    } catch (error) {
      sessionStorage.removeItem(CANVA_PENDING_IMAGE);
      toast.error(error.response?.data?.detail || 'Could not connect to Canva.');
    }
  };

  const makeEditable = async () => {
    if (!outputFile) return;
    if (!canvaStatus.connected) return connectCanva();
    const canvaWindow = window.open('about:blank', '_blank');
    if (canvaWindow) canvaWindow.opener = null;
    const form = new FormData();
    form.append('image', outputFile, outputFile.name);
    setCanvaBusy(true);
    try {
      const { data } = await api.post('/canva/make-editable', form, { timeout: 180000 });
      setEditUrl(data.edit_url);
      if (canvaWindow) canvaWindow.location.href = data.edit_url;
      toast.success('Your image is on a Canva canvas.');
    } catch (error) {
      canvaWindow?.close();
      toast.error(error.response?.data?.detail || error.message || 'Canva could not prepare this image.');
    } finally {
      setCanvaBusy(false);
    }
  };

  const deleteLibraryImage = async (image) => {
    if (!window.confirm('Delete this image from your Image Library?')) return;
    try {
      if (image.id.startsWith('local-')) {
        writeLocalLibrary(readLocalLibrary().filter((item) => item.id !== image.id));
      } else {
        await api.delete(`/image-studio/images/${image.id}`);
      }
      setLibraryImages((current) => current.filter((item) => item.id !== image.id));
      setLibraryCount((current) => Math.max(0, current - 1));
      if (savedOutputId === image.id) setSavedOutputId('');
      toast.success('Image removed from your library.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not delete this image.');
    }
  };

  const deleteAllImages = async () => {
    setDeletingAll(true);
    try {
      const { data } = await api.delete('/image-studio/images');
      let localStorageError = null;
      try {
        writeLocalLibrary([]);
      } catch (error) {
        localStorageError = error;
      }
      const remainingLocal = localStorageError ? readLocalLibrary() : [];
      setLibraryImages(remainingLocal);
      setLibraryCount(remainingLocal.length);
      if (!remainingLocal.some((image) => image.id === savedOutputId)) setSavedOutputId('');
      setDeleteAllConfirm(false);
      if (localStorageError) {
        toast.error(`Cloud images were deleted, but local copies could not be cleared: ${localStorageError.message}`);
      } else {
        toast.success(`${data.deleted || 0} cloud images and local copies deleted.`);
      }
    } catch (error) {
      const localImages = readLocalLibrary();
      if (localImages.length) {
        try {
          writeLocalLibrary([]);
          setLibraryImages((current) => current.filter((image) => !image.id.startsWith('local-')));
          setLibraryCount((current) => Math.max(0, current - localImages.length));
          setDeleteAllConfirm(false);
          toast.error(`Cloud images could not be deleted, but ${localImages.length} device-only image(s) were removed.`);
        } catch (localError) {
          toast.error(localError.message || error.response?.data?.detail || 'Could not delete all images.');
        }
      } else {
        toast.error(error.response?.data?.detail || 'Could not delete all cloud images. Your library was left unchanged.');
      }
    } finally {
      setDeletingAll(false);
    }
  };

  const pollinations = providers.pollinations || {};
  const gemini = providers.gemini || {};
  const selectedProviderConfigured = isProviderConfigured(providers[provider]);

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="image-studio">
      <div className="m-page ais-page">
        <header className="ais-studio-banner">
          <div className="ais-studio-banner__identity">
            <span className="ais-studio-banner__icon"><Sparkles size={22} /></span>
            <div>
              <span className="ais-studio-banner__eyebrow">MORROW CREATIVE STUDIO</span>
              <h1>AI Image Studio</h1>
              <p>Make polished, on-brand visuals ready for your next post.</p>
            </div>
          </div>
          <div className="ais-studio-banner__actions">
            <span className={`ais-kit-status ${brandKitApplied ? 'is-applied' : brandKitSaved ? 'is-saved' : 'is-unsaved'}`}>
              <BadgeCheck size={15} />
              {brandKitApplied ? 'Brand Kit applied' : brandKitSaved ? 'Brand Kit saved' : 'Unsaved changes'}
            </span>
            {canvaStatus.connected ? (
              <div className="ais-header-actions"><span className="ais-connected"><span /> Canva connected</span><Button variant="secondary" onClick={connectCanva}>Reconnect</Button></div>
            ) : canvaStatus.configured ? (
              <Button variant="secondary" icon={ImagePlus} onClick={connectCanva}>Connect Canva</Button>
            ) : null}
          </div>
        </header>

        {loading ? <div className="ais-loading" role="status"><LoaderCircle className="ais-spin" /> Loading your studio…</div> : (
          <div className="ais-layout">
            <div className="ais-card-shell ais-brand-shell">
            <section className="ais-panel ais-brand-panel">
              <div className="ais-panel-heading">
                <span className="ais-heading-icon ais-brand-icon"><Palette size={19} /></span>
                <div><h2>Your brand kit</h2><p>Saved to your Morrow account</p></div>
              </div>

              <form onSubmit={saveBrandKit} className="ais-brand-form">
                <label className="ais-field"><span>Brand name</span><input value={profile.brand_name} maxLength={120} onChange={(event) => updateProfile({ brand_name: event.target.value })} placeholder="e.g. Sunday Studio" /></label>
                <div className="ais-field">
                  <span>Brand colors</span>
                  <div className="ais-colors">
                    {colors.slice(0, 3).map((color, index) => (
                      <label className="ais-color" key={index}>
                        <span className="ais-color__meta">
                          <input aria-label={`Choose brand color ${index + 1}`} type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#6D5DFC'} onChange={(event) => updateColor(index, event.target.value)} />
                          <small>Color {index + 1}</small>
                        </span>
                        <input className="ais-color__hex" aria-label={`Brand color ${index + 1} hex`} value={color} maxLength={7} onChange={(event) => updateColor(index, event.target.value)} />
                      </label>
                    ))}
                  </div>
                </div>
                <label className="ais-field"><span>Brand voice</span><textarea rows="4" maxLength={600} value={profile.brand_voice} onChange={(event) => updateProfile({ brand_voice: event.target.value })} placeholder="Describe the feeling and style your brand should express in visuals…" /><small className="ais-char-count">{profile.brand_voice.length}/600</small></label>
                <section className="ais-typography" aria-labelledby="ais-typography-title">
                  <div className="ais-typography__heading">
                    <span className="ais-typography__icon"><Type size={16} /></span>
                    <div><h3 id="ais-typography-title">Typography &amp; Text in Visuals</h3><p>Choose if images should include branded words.</p></div>
                  </div>
                  <div className="ais-text-toggle" role="group" aria-label="Text overlay preference">
                    <button type="button" className={!profile.include_text ? 'is-selected' : ''} aria-pressed={!profile.include_text} onClick={() => updateProfile({ include_text: false })}>No Text <small>Pure Visual</small></button>
                    <button type="button" className={profile.include_text ? 'is-selected' : ''} aria-pressed={profile.include_text} onClick={() => updateProfile({ include_text: true })}>Include Text <small>Branded Typography</small></button>
                  </div>
                  <div className="ais-type-grid" role="group" aria-label="Typography style">
                    {TYPOGRAPHY_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`ais-type-option ${profile.typography_style === option.value ? 'is-selected' : ''}`}
                        aria-pressed={profile.typography_style === option.value}
                        onClick={() => updateProfile({ typography_style: option.value })}
                      >
                        <span className={option.className}>Aa</span>
                        <strong>{option.label}</strong>
                        <small>{option.detail}</small>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="ais-field">
                  <span>Logo</span>
                  {profile.logo_url ? (
                    <div className="ais-logo-preview"><img src={profile.logo_url} alt="Uploaded brand logo" /><Button size="sm" variant="secondary" icon={Trash2} onClick={removeLogo}>Remove</Button></div>
                  ) : (
                    <button
                      type="button"
                      className={`ais-upload group ${logoDragging ? 'is-dragging' : ''}`}
                      onClick={() => logoInput.current?.click()}
                      onDragOver={(event) => { event.preventDefault(); setLogoDragging(true); }}
                      onDragLeave={() => setLogoDragging(false)}
                      onDrop={dropLogo}
                      disabled={uploading}
                    >
                      <span className="ais-upload-icon">{uploading ? <LoaderCircle size={19} className="ais-spin" /> : <Upload size={19} />}</span>
                      <strong>{uploading ? 'Uploading logo…' : 'Upload your logo'}</strong>
                      <small>PNG, JPG or WebP · up to 5 MB</small>
                    </button>
                  )}
                  <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} hidden />
                </div>
                <Button type="submit" variant="primary" icon={saving ? LoaderCircle : BadgeCheck} disabled={saving || uploading} className={`ais-save-button ${saving ? 'is-saving' : ''}`}>{saving ? 'Saving…' : 'Save brand kit'}</Button>
              </form>
            </section>
            </div>

            <div className="ais-workspace">
              <div className="ais-card-shell ais-create-shell">
              <form className="ais-panel ais-create-panel" onSubmit={generate}>
                <div className="ais-panel-heading">
                  <span className="ais-heading-icon ais-spark-icon"><Sparkles size={19} /></span>
                  <div><h2>Make an image</h2><p>Tell Morrow what you want to create</p></div>
                </div>
                {brandKitSaved ? (
                  <div className="ais-sync-banner">
                    <div className="ais-sync-banner__details">
                      <strong><BadgeCheck size={15} /> Brand Kit Synced</strong>
                      <span className="ais-sync-banner__name">{profile.brand_name || 'Your brand'} · {profile.include_text ? `Include Text · ${TYPOGRAPHY_OPTIONS.find((item) => item.value === profile.typography_style)?.label || 'Modern Sans'}` : 'No Text'}</span>
                      <span className="ais-sync-banner__colors" aria-label={`Brand colors ${colors.slice(0, 3).join(', ')}`}>
                        {colors.slice(0, 3).map((color, index) => <i key={`${color}-${index}`} style={{ backgroundColor: color }} title={color} />)}
                      </span>
                    </div>
                    <button type="button" className="ais-apply-toggle" role="switch" aria-checked={shouldApplyBrandKit} disabled={brandKitForced} title={brandKitForced ? 'Morrow Plus always uses your saved Brand Kit.' : undefined} onClick={() => setIncludeBrandKit((current) => !current)}>
                      <span>{brandKitForced ? 'Included with Morrow Plus' : 'Apply Brand Kit to Generation'}</span><i aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="ais-sync-prompt"><BadgeCheck size={15} /> Save your Brand Kit to sync colors, typography, and smart ideas here.</div>
                )}
                <label className="ais-field"><span>Image idea</span><textarea rows="4" value={prompt} maxLength={3000} onChange={(event) => setPrompt(event.target.value)} placeholder="A launch post for our new matcha skincare line, with a calm morning routine…" /></label>
                {brandKitSaved && (
                  <div className="ais-suggestions" aria-live="polite">
                    <div className="ais-suggestions__heading"><Sparkles size={14} /><span>Smart ideas for your brand</span></div>
                    {suggestionLoading ? <span className="ais-suggestions__status"><LoaderCircle size={13} className="ais-spin" /> Finding on-brand ideas…</span> : null}
                    {suggestions.length > 0 && <div className="ais-suggestion-list">{suggestions.map((idea, index) => <button key={`${idea}-${index}`} type="button" onClick={() => setPrompt(idea)}>{idea}</button>)}</div>}
                    {suggestionError && <span className="ais-suggestions__error">{suggestionError}</span>}
                  </div>
                )}
                <div className="ais-provider-label">Choose a creative style</div>
                <div className="ais-provider-grid">
                  {Object.entries(PROVIDER_LABELS).map(([key, item]) => {
                    const state = providers[key] || {};
                    return (
                      <button key={key} type="button" className={`ais-provider ${provider === key ? 'is-selected' : ''}`} onClick={() => setProvider(key)} disabled={!isProviderConfigured(state)} aria-pressed={provider === key}>
                        <span className="ais-provider-radio" />
                        <span className="ais-provider-copy"><strong>{item.name}</strong><span>{item.detail}</span><small>{isProviderConfigured(state) ? item.description : state.reason || 'Not configured on this server.'}</small></span>
                        <Sparkles className="ais-provider-spark" size={17} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                {providerStatusError ? <p className="ais-provider-warning">{providerStatusError}</p> : providersLoaded && !isProviderConfigured(pollinations) && !isProviderConfigured(gemini) && <p className="ais-provider-warning">No image provider is configured. Check the backend image provider settings.</p>}
                <Button type="submit" variant="primary" icon={generating ? LoaderCircle : Sparkles} disabled={generating || deletingAll || !prompt.trim() || !selectedProviderConfigured} className={`ais-generate-button ${generating ? 'is-generating' : ''}`}>
                  {generating ? 'Creating your image…' : 'Generate image'}
                </Button>
              </form>
              </div>

              <section className={`ais-panel ais-result-panel ${outputUrl ? 'has-result' : ''}`} aria-live="polite">
                {outputUrl ? (
                  <>
                    <div className="ais-result-head"><div><span className="ais-result-kicker">Your creation</span><h2>Ready to use</h2></div></div>
                    <SocialPostPreview
                      name={profile.brand_name || user?.profile?.business_name || user?.display_name || user?.username?.split('@')[0] || 'Your account'}
                      avatar={profile.logo_url || user?.avatar_url}
                      image={outputUrl}
                      caption={postCaption}
                      captionPlaceholder="Double-click to write a caption for this image…"
                      editable
                      onCaptionChange={setPostCaption}
                    />
                    <div className="ais-result-actions">
                      <a className="m-btn m-btn--primary ais-save-image ais-action-pill" href={outputUrl} download="morrow-branded-image.png"><Download size={16} aria-hidden="true" /> Download</a>
                      <Button variant="primary" icon={savedOutputId ? Check : savingImage ? LoaderCircle : FolderOpen} disabled={savingImage || deletingAll || Boolean(savedOutputId)} onClick={saveToLibrary} className={`ais-save-to-library ais-action-pill ${savedOutputId ? 'is-saved' : ''}`}>{savedOutputId ? 'Saved ✓' : savingImage ? 'Saving…' : 'Save to Library'}</Button>
                      <button type="button" className="ais-use-image ais-action-pill" onClick={useCurrentImageInPost}>Use in Post <ArrowUpRight size={15} /></button>
                      <Button variant="secondary" icon={Sparkles} disabled={generating || deletingAll || !prompt.trim() || !selectedProviderConfigured} onClick={() => generate()} className="ais-regenerate ais-action-pill">Regenerate</Button>
                      {canvaStatus.configured && <Button variant="secondary" icon={canvaBusy ? LoaderCircle : ImagePlus} onClick={makeEditable} disabled={canvaBusy}>{canvaBusy ? 'Sending image to Canva…' : canvaStatus.connected ? 'Edit in Canva' : 'Connect Canva to edit'}</Button>}
                      {editUrl && <a className="m-btn m-btn--primary" href={editUrl} target="_blank" rel="noreferrer">Open in Canva</a>}
                    </div>
                    {canvaStatus.configured && <p className="ais-canva-note">Opens a new Canva design with your image on the canvas. Edit it using Canva’s tools.</p>}
                  </>
                ) : (
                  <div className="ais-empty">
                    <div className="ais-empty-art"><div /><div /><ImagePlus size={32} /></div>
                    <h2>Your image will appear here</h2>
                    <p>{shouldApplyBrandKit ? 'Your saved logo, colors, and visual direction will guide the result.' : 'Your prompt will guide a standalone visual without Brand Kit styling.'}</p>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        <section className="ais-panel ais-library-panel" aria-labelledby="ais-library-title">
          <div className="ais-library-heading">
            <div className="ais-panel-heading">
              <span className="ais-heading-icon ais-library-icon"><FolderOpen size={19} /></span>
              <div><h2 id="ais-library-title">Image Library</h2><p>Your generated images, saved to this Morrow account</p></div>
            </div>
            <span className="ais-library-count">{libraryCount} saved</span>
            {libraryCount > 0 && (deleteAllConfirm ? (
              <div className="ais-delete-all-confirm" role="group" aria-label="Confirm deleting all images">
                <strong>Confirm Delete All?</strong>
                <button type="button" onClick={deleteAllImages} disabled={deletingAll}>{deletingAll ? 'Deleting…' : 'Confirm'}</button>
                <button type="button" onClick={() => setDeleteAllConfirm(false)} disabled={deletingAll}>Cancel</button>
              </div>
            ) : <button type="button" className="ais-delete-all" onClick={() => setDeleteAllConfirm(true)}>Delete All</button>)}
            <button type="button" className="ais-library-use" onClick={() => navigate('/create')}>Use an image in a post <ArrowUpRight size={16} /></button>
          </div>
          {libraryLoading ? <div className="ais-library-loading"><LoaderCircle size={17} className="ais-spin" /> Loading saved images…</div> : libraryImages.length ? (
            <div className="ais-library-grid">
              {libraryImages.map((image) => (
                <article className="ais-library-card" key={image.id}>
                  <button type="button" className="ais-library-preview" onClick={() => useImageInPost(image)} aria-label={`Use ${image.prompt || 'saved image'} in a post`}>
                    <img src={image.url} alt={image.prompt || 'Generated image'} loading="lazy" />
                    <span className="ais-library-use-overlay">Use in Post <ArrowUpRight size={14} /></span>
                  </button>
                  <a className="ais-library-inspect" href={image.url} target="_blank" rel="noreferrer" aria-label="Preview image full size"><Eye size={15} /></a>
                  <div className="ais-library-card__info"><strong>{image.prompt || 'Generated image'}</strong><span>{CREATIVE_ENGINE_NAMES[image.provider] || 'Morrow Image'} · {image.created_at ? new Date(image.created_at).toLocaleDateString() : 'Saved'}</span></div>
                  <a className="ais-library-download" href={image.url} download aria-label="Download image"><Download size={15} /></a>
                  <button type="button" className="ais-library-delete" aria-label="Delete image" onClick={() => deleteLibraryImage(image)}><Trash2 size={16} /></button>
                </article>
              ))}
            </div>
          ) : (
            <div className="ais-library-empty">
              <span className="ais-empty-gallery-icon"><FolderOpen size={20} /></span>
              <div><strong>No saved images yet</strong><p>Save a generated image to keep it here and use it in Create Post.</p></div>
            </div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  );
}
