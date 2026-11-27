import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Download, FolderOpen, ImagePlus, LoaderCircle, Palette, Sparkles, Trash2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { ensureToken } from '../api/tokens';
import WorkspaceShell from '../components/WorkspaceShell';
import SocialPostPreview from '../components/SocialPostPreview';
import { Button, PageHeader } from '../components/ui';
import './AIImageStudio.css';

const DEFAULT_PROFILE = {
  brand_name: '',
  brand_voice: '',
  colors: ['#6D5DFC', '#49C6B5', '#F4C84A'],
  logo_url: null,
};
const CANVA_PENDING_IMAGE = 'morrow.canva.pending-image';

const PROVIDER_LABELS = {
  pollinations: { name: 'Morrow Spark', detail: 'Fast concepts', description: 'Explore ideas quickly with expressive, social-ready visuals.' },
  gemini: { name: 'Morrow Plus', detail: 'Brand-guided', description: 'Create polished visuals guided by your brand and uploaded logo.' },
};

const CREATIVE_ENGINE_NAMES = { pollinations: 'Morrow Spark', gemini: 'Morrow Plus' };

export default function AIImageStudio({ user, onLogout }) {
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [providers, setProviders] = useState({});
  const [provider, setProvider] = useState('pollinations');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [canvaStatus, setCanvaStatus] = useState({ configured: false, connected: false });
  const [canvaBusy, setCanvaBusy] = useState(false);
  const [editUrl, setEditUrl] = useState('');
  const [outputUrl, setOutputUrl] = useState('');
  const [outputFile, setOutputFile] = useState(null);
  const [postCaption, setPostCaption] = useState('');
  const [libraryImages, setLibraryImages] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const logoInput = useRef(null);
  const colors = profile.colors?.length ? profile.colors : DEFAULT_PROFILE.colors;

  const refreshLibrary = async () => {
    setLibraryLoading(true);
    try {
      const { data } = await api.get('/image-studio/images');
      setLibraryImages(Array.isArray(data.images) ? data.images : []);
    } catch {
      setLibraryImages([]);
    } finally {
      setLibraryLoading(false);
    }
  };

  useEffect(() => { refreshLibrary(); }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get('/image-studio/brand-profile'), api.get('/image-studio/providers'), api.get('/canva/status')])
      .then(([brandResponse, providerResponse, canvaResponse]) => {
        if (cancelled) return;
        setProfile({ ...DEFAULT_PROFILE, ...brandResponse.data });
        setProviders(providerResponse.data.providers || {});
        setCanvaStatus(canvaResponse.data || { configured: false, connected: false });
        const params = new URLSearchParams(window.location.search);
        if (params.get('canva_connected') === 'true') toast.success('Canva is connected.');
        if (params.get('canva_connected') === 'false') toast.error('Canva connection could not be completed.');
        if (params.has('canva_connected')) {
          params.delete('canva_connected');
          params.delete('canva_error');
          const query = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
        }
        if (!providerResponse.data.providers?.pollinations?.available && providerResponse.data.providers?.gemini?.available) {
          setProvider('gemini');
        }
      })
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

  const updateProfile = (patch) => setProfile((current) => ({ ...current, ...patch }));
  const updateColor = (index, value) => updateProfile({ colors: colors.map((color, i) => i === index ? value.toUpperCase() : color) });

  const saveBrandKit = async (event) => {
    event?.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put('/image-studio/brand-profile', {
        brand_name: profile.brand_name,
        brand_voice: profile.brand_voice,
        colors,
      });
      setProfile((current) => ({ ...current, ...data.profile }));
      toast.success('Brand kit saved.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not save your brand kit.');
    } finally {
      setSaving(false);
    }
  };

  const uploadLogo = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    try {
      const { data } = await api.post('/image-studio/logo', form);
      updateProfile({ logo_url: data.logo_url });
      toast.success('Logo uploaded.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not upload that logo.');
    } finally {
      setUploading(false);
    }
  };

  const removeLogo = async () => {
    try {
      await api.delete('/image-studio/logo');
      updateProfile({ logo_url: null });
      toast.success('Logo removed.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not remove the logo.');
    }
  };

  const generate = async (event) => {
    event.preventDefault();
    if (!prompt.trim()) return toast.error('Describe the image you want to create.');
    if (!ensureToken()) return;
    setGenerating(true);
    setEditUrl('');
    try {
      const { data: saved } = await api.put('/image-studio/brand-profile', {
        brand_name: profile.brand_name,
        brand_voice: profile.brand_voice,
        colors,
      });
      setProfile((current) => ({ ...current, ...saved.profile }));
      const form = new FormData();
      form.append('prompt', prompt.trim());
      form.append('provider', provider);
      const result = await api.post('/image-studio/generate', form, { responseType: 'blob', timeout: 200000 });
      const file = new File([result.data], 'morrow-branded-image.png', { type: result.headers['content-type'] || 'image/png' });
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      setOutputFile(file);
      setOutputUrl(URL.createObjectURL(file));
      await refreshLibrary();
      toast.success('Your branded image is ready.');
    } catch (error) {
      let message = error.response?.data?.detail || error.message || 'Image generation failed.';
      if (error.response?.data instanceof Blob) {
        try {
          const body = JSON.parse(await error.response.data.text());
          message = body.detail || message;
        } catch { /* keep the request message */ }
      }
      toast.error(message);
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
      await api.delete(`/image-studio/images/${image.id}`);
      setLibraryImages((current) => current.filter((item) => item.id !== image.id));
      toast.success('Image removed from your library.');
    } catch (error) {
      toast.error(error.response?.data?.detail || 'Could not delete this image.');
    }
  };

  const pollinations = providers.pollinations || {};
  const gemini = providers.gemini || {};

  return (
    <WorkspaceShell user={user} onLogout={onLogout} active="image-studio">
      <div className="m-page ais-page">
        <PageHeader
          eyebrow="Create on brand"
          title="AI Image Studio"
          subtitle="Shape a visual direction, bring in your brand kit, and create a ready-to-use image."
          actions={canvaStatus.connected ? (
            <div className="ais-header-actions"><span className="ais-connected"><span /> Canva connected</span><Button variant="secondary" onClick={connectCanva}>Reconnect</Button></div>
          ) : canvaStatus.configured ? (
            <Button variant="secondary" icon={ImagePlus} onClick={connectCanva}>Connect Canva</Button>
          ) : null}
        />

        {loading ? <div className="ais-loading" role="status"><LoaderCircle className="ais-spin" /> Loading your studio…</div> : (
          <div className="ais-layout">
            <section className="ais-panel ais-brand-panel">
              <div className="ais-panel-heading">
                <span className="ais-heading-icon"><Palette size={18} /></span>
                <div><h2>Your brand kit</h2><p>Saved to your Morrow account</p></div>
              </div>

              <form onSubmit={saveBrandKit} className="ais-brand-form">
                <label className="ais-field"><span>Brand name</span><input value={profile.brand_name} maxLength={120} onChange={(event) => updateProfile({ brand_name: event.target.value })} placeholder="e.g. Sunday Studio" /></label>
                <div className="ais-field">
                  <span>Brand colors</span>
                  <div className="ais-colors">
                    {colors.slice(0, 3).map((color, index) => (
                      <label className="ais-color" key={index}>
                        <input aria-label={`Brand color ${index + 1}`} type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#6D5DFC'} onChange={(event) => updateColor(index, event.target.value)} />
                        <input aria-label={`Brand color ${index + 1} hex`} value={color} maxLength={7} onChange={(event) => updateColor(index, event.target.value)} />
                      </label>
                    ))}
                  </div>
                </div>
                <label className="ais-field"><span>Brand voice</span><textarea rows="4" maxLength={600} value={profile.brand_voice} onChange={(event) => updateProfile({ brand_voice: event.target.value })} placeholder="Describe the feeling and style your brand should express in visuals…" /><small>{profile.brand_voice.length}/600</small></label>
                <div className="ais-field">
                  <span>Logo</span>
                  {profile.logo_url ? (
                    <div className="ais-logo-preview"><img src={profile.logo_url} alt="Uploaded brand logo" /><Button size="sm" variant="secondary" icon={Trash2} onClick={removeLogo}>Remove</Button></div>
                  ) : (
                    <button type="button" className="ais-upload" onClick={() => logoInput.current?.click()} disabled={uploading}>
                      {uploading ? <LoaderCircle size={18} className="ais-spin" /> : <Upload size={18} />}
                      <strong>{uploading ? 'Uploading logo…' : 'Upload your logo'}</strong>
                      <small>PNG, JPG or WebP · up to 5 MB</small>
                    </button>
                  )}
                  <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} hidden />
                </div>
                <Button type="submit" variant="secondary" disabled={saving || uploading} className="ais-save-button">{saving ? 'Saving…' : 'Save brand kit'}</Button>
              </form>
            </section>

            <div className="ais-workspace">
              <form className="ais-panel ais-create-panel" onSubmit={generate}>
                <div className="ais-panel-heading">
                  <span className="ais-heading-icon ais-spark-icon"><Sparkles size={18} /></span>
                  <div><h2>Make an image</h2><p>Tell Morrow what you want to create</p></div>
                </div>
                <label className="ais-field"><span>Image idea</span><textarea rows="4" value={prompt} maxLength={3000} onChange={(event) => setPrompt(event.target.value)} placeholder="A launch post for our new matcha skincare line, with a calm morning routine…" /></label>
                <div className="ais-provider-label">Choose a creative style</div>
                <div className="ais-provider-grid">
                  {Object.entries(PROVIDER_LABELS).map(([key, item]) => {
                    const state = providers[key] || {};
                    return (
                      <button key={key} type="button" className={`ais-provider ${provider === key ? 'is-selected' : ''}`} onClick={() => setProvider(key)} disabled={!state.available} aria-pressed={provider === key}>
                        <span className="ais-provider-radio" />
                        <span className="ais-provider-copy"><strong>{item.name}</strong><span>{item.detail}</span><small>{state.available ? item.description : 'Temporarily unavailable'}</small></span>
                        <Sparkles className="ais-provider-spark" size={17} aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                {!pollinations.configured && !gemini.configured && <p className="ais-provider-warning">Image generation is not configured yet. Add an image API key in your backend settings.</p>}
                <Button type="submit" variant="primary" icon={generating ? LoaderCircle : Sparkles} disabled={generating || !prompt.trim() || !providers[provider]?.available} className={`ais-generate-button ${generating ? 'is-generating' : ''}`}>
                  {generating ? 'Creating your image…' : 'Generate image'}
                </Button>
              </form>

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
                      <a className="m-btn m-btn--primary ais-save-image" href={outputUrl} download="morrow-branded-image.png"><Download size={17} aria-hidden="true" /> Save image</a>
                      {canvaStatus.configured && <Button variant="secondary" icon={canvaBusy ? LoaderCircle : ImagePlus} onClick={makeEditable} disabled={canvaBusy}>{canvaBusy ? 'Sending image to Canva…' : canvaStatus.connected ? 'Edit in Canva' : 'Connect Canva to edit'}</Button>}
                      {editUrl && <a className="m-btn m-btn--primary" href={editUrl} target="_blank" rel="noreferrer">Open in Canva</a>}
                    </div>
                    {canvaStatus.configured && <p className="ais-canva-note">Opens a new Canva design with your image on the canvas. Edit it using Canva’s tools.</p>}
                  </>
                ) : (
                  <div className="ais-empty">
                    <div className="ais-empty-art"><div /><div /><ImagePlus size={32} /></div>
                    <h2>Your image will appear here</h2>
                    <p>Your saved logo, colors, and visual direction will be applied to the result.</p>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        <section className="ais-panel ais-library-panel" aria-labelledby="ais-library-title">
          <div className="ais-library-heading">
            <div className="ais-panel-heading">
              <span className="ais-heading-icon"><FolderOpen size={18} /></span>
              <div><h2 id="ais-library-title">Image Library</h2><p>Your generated images, saved to this Morrow account</p></div>
            </div>
            <Link className="ais-library-use" to="/create">Use an image in a post <ArrowUpRight size={16} /></Link>
          </div>
          {libraryLoading ? <div className="ais-library-loading"><LoaderCircle size={17} className="ais-spin" /> Loading saved images…</div> : libraryImages.length ? (
            <div className="ais-library-grid">
              {libraryImages.map((image) => (
                <article className="ais-library-card" key={image.id}>
                  <img src={image.url} alt={image.prompt || 'Generated image'} loading="lazy" />
                  <div className="ais-library-card__info"><strong>{image.prompt || 'Generated image'}</strong><span>{CREATIVE_ENGINE_NAMES[image.provider] || 'Morrow Image'} · {image.created_at ? new Date(image.created_at).toLocaleDateString() : 'Saved'}</span></div>
                  <button type="button" className="ais-library-delete" aria-label="Delete image" onClick={() => deleteLibraryImage(image)}><Trash2 size={16} /></button>
                </article>
              ))}
            </div>
          ) : (
            <div className="ais-library-empty"><FolderOpen size={22} /><div><strong>No saved images yet</strong><p>Images you generate here will appear in this library and in Create Post.</p></div></div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  );
}
