import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiArrowLeft,
  FiPlus,
  FiSave,
  FiSend,
  FiTrash2,
  FiImage,
  FiType,
  FiArrowUp,
  FiArrowDown,
  FiEdit2,
  FiEye,
} from "react-icons/fi";
import { supabase } from "../lib/supabase";

const ADMIN_EMAILS = ["evijecarif57@gmail.com"];
const R2_PUBLIC_URL = "https://media.umuhuza.online";

const emptyArticle = () => ({
  title: "",
  category: "Urukundo",
  preview: "",
  cover_image_url: "",
  content_blocks: [{ type: "text", text: "" }],
  likes_count: 0,
  comments_count: 0,
  views_count: 0,
  status: "draft",
});

const inputStyle = {
  width: "100%",
  padding: "12px 14px",
  border: "1px solid #d9dce3",
  borderRadius: 9,
  fontSize: 15,
  boxSizing: "border-box",
  background: "#fff",
  color: "#20232b",
};

const buttonStyle = {
  border: "none",
  borderRadius: 8,
  padding: "10px 15px",
  cursor: "pointer",
  fontWeight: 600,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 7,
};

const slugify = (value) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "article";

const fileToJpeg = (file) =>
  new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please select a valid image."));
      return;
    }

    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      try {
        const maxDimension = 1600;
        const scale = Math.min(
          1,
          maxDimension / Math.max(image.width, image.height)
        );

        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);

        const context = canvas.getContext("2d");
        if (!context) throw new Error("Unable to process this image.");

        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              reject(new Error("Image conversion failed."));
              return;
            }
            if (blob.size > 5 * 1024 * 1024) {
              reject(new Error("Image is larger than the 5 MB upload limit."));
              return;
            }
            resolve(blob);
          },
          "image/jpeg",
          0.82
        );
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        reject(error);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to read the selected image."));
    };

    image.src = objectUrl;
  });

const uploadToR2 = async ({ role, file }) => {
  const jpeg = await fileToJpeg(file);

  const { data, error } = await supabase.functions.invoke(
    "r2-upload-url",
    {
      body: {
        category: "menyanibi",
        role,
        contentType: "image/jpeg",
        fileSize: jpeg.size,
      },
    }
  );

  if (error) {
    throw new Error(`Unable to prepare R2 upload: ${error.message}`);
  }

  if (!data?.uploadUrl || !data?.objectKey) {
    throw new Error("Invalid R2 upload response.");
  }

  const response = await fetch(data.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: jpeg,
  });

  if (!response.ok) {
    throw new Error(`Cloudflare upload failed (${response.status}).`);
  }

  const encodedKey = data.objectKey
    .split("/")
    .map(encodeURIComponent)
    .join("/");

  return `${R2_PUBLIC_URL}/${encodedKey}`;
};

function AdminMenyanibi() {
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [posts, setPosts] = useState([]);
  const [article, setArticle] = useState(emptyArticle());
  const [editingId, setEditingId] = useState(null);
  const [loadingList, setLoadingList] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const loadPosts = useCallback(async () => {
    setLoadingList(true);

    const { data, error } = await supabase
      .from("menyanibi_posts")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      setErrorMessage(`Unable to load articles: ${error.message}`);
    } else {
      setPosts(data || []);
    }

    setLoadingList(false);
  }, []);

  useEffect(() => {
    let active = true;

    const checkAdmin = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (!active) return;

        if (error || !user) {
          navigate("/login");
          return;
        }

        const email = user.email?.toLowerCase().trim();
        const allowed = ADMIN_EMAILS.some(
          (admin) => admin.toLowerCase().trim() === email
        );

        if (!allowed) {
          navigate("/member-home");
          return;
        }

        setIsAdmin(true);
        await loadPosts();
      } catch (error) {
        console.error(error);
        if (active) navigate("/member-home");
      } finally {
        if (active) setChecking(false);
      }
    };

    checkAdmin();

    return () => {
      active = false;
    };
  }, [navigate, loadPosts]);

  const updateArticle = (field, value) => {
    setArticle((current) => ({ ...current, [field]: value }));
  };

  const startNewArticle = () => {
    setEditingId(null);
    setArticle(emptyArticle());
    setMessage("");
    setErrorMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const editArticle = (post) => {
    setEditingId(post.id);
    setArticle({
      title: post.title || "",
      category: post.category || "Urukundo",
      preview: post.preview || "",
      cover_image_url: post.cover_image_url || "",
      content_blocks: Array.isArray(post.content_blocks)
        ? post.content_blocks
        : [],
      likes_count: Number(post.likes_count || 0),
      comments_count: Number(post.comments_count || 0),
      views_count: Number(post.views_count || 0),
      status: post.status || "draft",
    });
    setMessage("");
    setErrorMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCoverUpload = async (file) => {
    if (!file) return;

    try {
      setUploading("cover");
      setErrorMessage("");
      const url = await uploadToR2({ role: "cover", file });
      updateArticle("cover_image_url", url);
      setMessage("Cover image uploaded successfully.");
    } catch (error) {
      setErrorMessage(error.message || "Cover upload failed.");
    } finally {
      setUploading("");
    }
  };

  const handleBlockImageUpload = async (index, file) => {
    if (!file) return;

    try {
      setUploading(`block-${index}`);
      setErrorMessage("");

      const url = await uploadToR2({ role: "content", file });

      setArticle((current) => ({
        ...current,
        content_blocks: current.content_blocks.map((block, i) =>
          i === index ? { ...block, url } : block
        ),
      }));

      setMessage("Article image uploaded successfully.");
    } catch (error) {
      setErrorMessage(error.message || "Image upload failed.");
    } finally {
      setUploading("");
    }
  };

  const updateBlock = (index, changes) => {
    setArticle((current) => ({
      ...current,
      content_blocks: current.content_blocks.map((block, i) =>
        i === index ? { ...block, ...changes } : block
      ),
    }));
  };

  const addBlock = (type) => {
    setArticle((current) => ({
      ...current,
      content_blocks: [
        ...current.content_blocks,
        type === "text"
          ? { type: "text", text: "" }
          : { type: "image", url: "", alt: "" },
      ],
    }));
  };

  const removeBlock = (index) => {
    setArticle((current) => ({
      ...current,
      content_blocks: current.content_blocks.filter((_, i) => i !== index),
    }));
  };

  const moveBlock = (index, direction) => {
    setArticle((current) => {
      const blocks = [...current.content_blocks];
      const target = index + direction;

      if (target < 0 || target >= blocks.length) return current;

      [blocks[index], blocks[target]] = [blocks[target], blocks[index]];

      return { ...current, content_blocks: blocks };
    });
  };

  const saveArticle = async (status) => {
    if (saving || uploading) return;

    if (!article.title.trim()) {
      setErrorMessage("Please enter an article title.");
      return;
    }

    if (!article.category.trim() || !article.preview.trim()) {
      setErrorMessage("Please enter the category and short description.");
      return;
    }

    if (!article.cover_image_url) {
      setErrorMessage("Please upload a cover image before saving.");
      return;
    }

    if (
      article.content_blocks.some(
        (block) =>
          block.type === "image" && !block.url
      )
    ) {
      setErrorMessage("Please upload or remove every empty image block.");
      return;
    }

    try {
      setSaving(true);
      setMessage("");
      setErrorMessage("");

      const now = new Date().toISOString();
      const existing = posts.find((post) => post.id === editingId);

      const payload = {
        title: article.title.trim(),
        category: article.category.trim(),
        preview: article.preview.trim(),
        cover_image_url: article.cover_image_url,
        content_blocks: article.content_blocks,
        likes_count: Math.max(0, Number(article.likes_count) || 0),
        comments_count: Math.max(0, Number(article.comments_count) || 0),
        views_count: Math.max(0, Number(article.views_count) || 0),
        status,
        slug: `${slugify(article.title)}-${editingId ? editingId.slice(0, 8) : Date.now().toString(36)}`,
        updated_at: now,
        published_at:
          status === "published"
            ? existing?.published_at || now
            : existing?.published_at || null,
      };

      if (editingId) {
        const { error } = await supabase
          .from("menyanibi_posts")
          .update(payload)
          .eq("id", editingId);

        if (error) throw error;
      } else {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;

        const { error } = await supabase
          .from("menyanibi_posts")
          .insert({
            ...payload,
            created_by: user.id,
          });

        if (error) throw error;
      }

      setMessage(
        status === "published"
          ? "Article published successfully."
          : "Draft saved successfully."
      );

      await loadPosts();
      startNewArticle();
    } catch (error) {
      console.error(error);
      setErrorMessage(error.message || "Unable to save this article.");
    } finally {
      setSaving(false);
    }
  };

  const deleteArticle = async (post) => {
    if (
      !window.confirm(
        `Delete "${post.title}" permanently? This cannot be undone.`
      )
    ) {
      return;
    }

    const { error } = await supabase
      .from("menyanibi_posts")
      .delete()
      .eq("id", post.id);

    if (error) {
      setErrorMessage(`Delete failed: ${error.message}`);
      return;
    }

    if (editingId === post.id) startNewArticle();

    setMessage("Article deleted.");
    await loadPosts();
  };

  if (checking) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        Checking administrator access...
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <div style={{ minHeight: "100vh", background: "#f5f6fa", padding: "24px 16px 60px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
          <button
            type="button"
            onClick={() => navigate("/menyanibi")}
            style={{ ...buttonStyle, background: "#fff", color: "#333", border: "1px solid #ddd" }}
          >
            <FiArrowLeft /> Back to Menyanibi
          </button>

          <button
            type="button"
            onClick={startNewArticle}
            style={{ ...buttonStyle, background: "#202b52", color: "#fff" }}
          >
            <FiPlus /> New article
          </button>
        </div>

        <div style={{ marginBottom: 22 }}>
          <h1 style={{ margin: "0 0 6px", color: "#202b52" }}>Menyanibi Article Manager</h1>
          <p style={{ margin: 0, color: "#687080" }}>
            Create, edit, publish, and manage your articles.
          </p>
        </div>

        {message && (
          <div style={{ padding: 12, marginBottom: 14, borderRadius: 8, background: "#e6f6ed", color: "#176b3a" }}>
            {message}
          </div>
        )}

        {errorMessage && (
          <div style={{ padding: 12, marginBottom: 14, borderRadius: 8, background: "#fdeaea", color: "#a32121" }}>
            {errorMessage}
          </div>
        )}

        <section style={{ background: "#fff", borderRadius: 14, padding: 22, marginBottom: 28, boxShadow: "0 2px 12px rgba(0,0,0,.05)" }}>
          <h2 style={{ marginTop: 0 }}>{editingId ? "Edit article" : "Create article"}</h2>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16 }}>
            <label style={{ display: "grid", gap: 7, fontWeight: 600 }}>
              Article title
              <input
                style={inputStyle}
                value={article.title}
                onChange={(e) => updateArticle("title", e.target.value)}
                placeholder="Enter article title"
              />
            </label>

            <label style={{ display: "grid", gap: 7, fontWeight: 600 }}>
              Category
              <input
                style={inputStyle}
                value={article.category}
                onChange={(e) => updateArticle("category", e.target.value)}
                placeholder="e.g. Urukundo"
              />
            </label>
          </div>

          <label style={{ display: "grid", gap: 7, fontWeight: 600, marginTop: 16 }}>
            Short description / preview
            <textarea
              style={{ ...inputStyle, minHeight: 90, resize: "vertical" }}
              value={article.preview}
              onChange={(e) => updateArticle("preview", e.target.value)}
              placeholder="Write a short introduction shown on the article card..."
            />
          </label>

          <div style={{ marginTop: 20 }}>
            <strong>Cover image</strong>
            <p style={{ color: "#687080", fontSize: 13, margin: "5px 0 10px" }}>
              Select an image. It will be converted to JPEG and uploaded to Cloudflare R2.
            </p>
            <input
              type="file"
              accept="image/*"
              disabled={!!uploading}
              onChange={(e) => {
                handleCoverUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {uploading === "cover" && <p>Uploading cover image...</p>}
            {article.cover_image_url && (
              <img
                src={article.cover_image_url}
                alt="Article cover preview"
                style={{ display: "block", width: "100%", maxWidth: 340, maxHeight: 210, objectFit: "cover", borderRadius: 10, marginTop: 12 }}
              />
            )}
          </div>

          <div style={{ marginTop: 26 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <h3 style={{ margin: 0 }}>Article content</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={() => addBlock("text")} style={{ ...buttonStyle, background: "#edf0fa", color: "#202b52" }}>
                  <FiType /> Add text
                </button>
                <button type="button" onClick={() => addBlock("image")} style={{ ...buttonStyle, background: "#edf0fa", color: "#202b52" }}>
                  <FiImage /> Add image
                </button>
              </div>
            </div>

            {article.content_blocks.map((block, index) => (
              <div key={index} style={{ border: "1px solid #e0e3eb", borderRadius: 10, padding: 14, marginTop: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <strong>{block.type === "image" ? `Image block ${index + 1}` : `Text block ${index + 1}`}</strong>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" title="Move up" disabled={index === 0} onClick={() => moveBlock(index, -1)} style={{ ...buttonStyle, padding: 8, background: "#f0f1f5" }}>
                      <FiArrowUp />
                    </button>
                    <button type="button" title="Move down" disabled={index === article.content_blocks.length - 1} onClick={() => moveBlock(index, 1)} style={{ ...buttonStyle, padding: 8, background: "#f0f1f5" }}>
                      <FiArrowDown />
                    </button>
                    <button type="button" title="Remove block" onClick={() => removeBlock(index)} style={{ ...buttonStyle, padding: 8, background: "#fdeaea", color: "#a32121" }}>
                      <FiTrash2 />
                    </button>
                  </div>
                </div>

                {block.type === "text" ? (
                  <textarea
                    style={{ ...inputStyle, minHeight: 150, resize: "vertical", lineHeight: 1.6 }}
                    value={block.text || ""}
                    onChange={(e) => updateBlock(index, { text: e.target.value })}
                    placeholder="Write this part of your article..."
                  />
                ) : (
                  <div>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={!!uploading}
                      onChange={(e) => {
                        handleBlockImageUpload(index, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    {uploading === `block-${index}` && <p>Uploading image...</p>}
                    <input
                      style={{ ...inputStyle, marginTop: 10 }}
                      value={block.alt || ""}
                      onChange={(e) => updateBlock(index, { alt: e.target.value })}
                      placeholder="Image description (optional)"
                    />
                    {block.url && (
                      <img
                        src={block.url}
                        alt={block.alt || "Article content"}
                        style={{ display: "block", maxWidth: "100%", maxHeight: 300, objectFit: "contain", borderRadius: 9, marginTop: 12 }}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div style={{ marginTop: 26 }}>
            <h3>Displayed counters</h3>
            <p style={{ color: "#687080", fontSize: 13 }}>
              These values are manually managed by the administrator.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
              {[
                ["likes_count", "Likes"],
                ["comments_count", "Comments"],
                ["views_count", "Views"],
              ].map(([field, label]) => (
                <label key={field} style={{ display: "grid", gap: 6, fontWeight: 600 }}>
                  {label}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    style={inputStyle}
                    value={article[field]}
                    onChange={(e) => updateArticle(field, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 26 }}>
            <button
              type="button"
              disabled={saving || !!uploading}
              onClick={() => saveArticle("draft")}
              style={{ ...buttonStyle, background: "#e9edf6", color: "#202b52", opacity: saving || uploading ? 0.6 : 1 }}
            >
              <FiSave /> {saving ? "Saving..." : "Save draft"}
            </button>

            <button
              type="button"
              disabled={saving || !!uploading}
              onClick={() => saveArticle("published")}
              style={{ ...buttonStyle, background: "#202b52", color: "#fff", opacity: saving || uploading ? 0.6 : 1 }}
            >
              <FiSend /> {saving ? "Saving..." : "Publish article"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={startNewArticle}
                style={{ ...buttonStyle, background: "#f0f1f5", color: "#333" }}
              >
                Cancel editing
              </button>
            )}
          </div>
        </section>

        <section style={{ background: "#fff", borderRadius: 14, padding: 22, boxShadow: "0 2px 12px rgba(0,0,0,.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Existing articles</h2>
            <button type="button" onClick={loadPosts} style={{ ...buttonStyle, background: "#edf0fa", color: "#202b52" }}>
              Refresh list
            </button>
          </div>

          {loadingList ? (
            <p>Loading articles...</p>
          ) : posts.length === 0 ? (
            <p style={{ color: "#687080" }}>No articles have been added to the database yet.</p>
          ) : (
            <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
              {posts.map((post) => (
                <div key={post.id} style={{ display: "flex", gap: 14, alignItems: "center", border: "1px solid #e5e7ed", borderRadius: 10, padding: 12, flexWrap: "wrap" }}>
                  {post.cover_image_url && (
                    <img src={post.cover_image_url} alt="" style={{ width: 92, height: 70, objectFit: "cover", borderRadius: 7 }} />
                  )}
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <strong>{post.title}</strong>
                    <div style={{ color: "#687080", fontSize: 13, marginTop: 5 }}>
                      {post.category} · {post.status} · {Number(post.views_count || 0).toLocaleString()} views
                    </div>
                  </div>
                  <button type="button" onClick={() => editArticle(post)} style={{ ...buttonStyle, background: "#edf0fa", color: "#202b52" }}>
                    <FiEdit2 /> Edit
                  </button>
                  {post.status === "published" && (
                    <button type="button" onClick={() => navigate(`/menyanibi/${post.slug}`)} style={{ ...buttonStyle, background: "#edf0fa", color: "#202b52" }}>
                      <FiEye /> View
                    </button>
                  )}
                  <button type="button" onClick={() => deleteArticle(post)} style={{ ...buttonStyle, background: "#fdeaea", color: "#a32121" }}>
                    <FiTrash2 /> Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default AdminMenyanibi;
