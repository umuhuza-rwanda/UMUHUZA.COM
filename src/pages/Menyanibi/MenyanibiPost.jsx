


import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  FiArrowLeft,
  FiHeart,
  FiMessageCircle,
  FiEye,
} from "react-icons/fi";
import umurangaLogo from "../../assets/umuranga.logo/UMURANGA.COM.png";
import { supabase } from "../../lib/supabase";
import "./Menyanibi.css";

function formatCount(value) {
  const number = Number(value || 0);

  if (number >= 1000000) {
    return `${(number / 1000000).toFixed(1).replace(/\.0$/, "")}m`;
  }

  if (number >= 1000) {
    return `${(number / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }

  return String(number);
}

function MenyanibiPost() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadPost() {
      setLoading(true);
      setError("");
      setPost(null);

      try {
        let query = supabase
          .from("menyanibi_posts")
          .select("*")
          .eq("status", "published");

        if (/^\d+$/.test(id || "")) {
          query = query.eq("legacy_id", id);
        } else {
          query = query.eq("slug", id);
        }

        const { data, error: fetchError } = await query.maybeSingle();

        if (fetchError) throw fetchError;

        if (active) {
          if (!data) {
            setPost(null);
          } else {
            setPost({
              title: data.title,
              category: data.category,
              image: data.cover_image_url,
              likes: formatCount(data.likes_count),
              comments: formatCount(data.comments_count),
              views: formatCount(data.views_count),
              content_blocks: Array.isArray(data.content_blocks)
                ? data.content_blocks
                : [],
            });
          }
        }
      } catch (err) {
        console.error("Error loading Menyanibi article:", err);

        if (active) {
          setError("Ntibyashobotse gufungura iyi nkuru. Ongera ugerageze.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPost();

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="menyanibi-page">
        <div className="menyanibi-empty">
          <p>Turimo gufungura inkuru...</p>
        </div>
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="menyanibi-page">
        <div className="menyanibi-empty">
          <h2>{error ? "Habaye ikibazo" : "Post not found"}</h2>
          {error && <p>{error}</p>}
          <button
            className="back-btn"
            onClick={() => navigate("/menyanibi")}
          >
            <FiArrowLeft /> Garuka ku nkuru
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="menyanibi-page">
      <header className="menyanibi-header">
        <div className="header-container">
          <button
            className="back-btn"
            onClick={() => navigate("/menyanibi")}
          >
            <FiArrowLeft /> Garuka
          </button>

          <img
            src={umurangaLogo}
            alt="UMURANGA"
            className="menyanibi-logo"
          />
        </div>
      </header>

      <div className="menyanibi-container">
        <article className="menyanibi-article">
          <div className="post-category">{post.category}</div>

          <h1 className="document-title">{post.title}</h1>

          {post.image && (
            <img
              src={post.image}
              alt={post.title}
              className="post-cover"
            />
          )}

          <div className="post-engagement">
            <span><FiHeart /> {post.likes}</span>
            <span><FiMessageCircle /> {post.comments}</span>
            <span><FiEye /> {post.views}</span>
          </div>

          <div className="post-content full-text">
            {post.content_blocks.map((block, blockIndex) => {
              if (block.type === "image" && block.url) {
                return (
                  <figure key={blockIndex} className="post-image-block">
                    <img
                      src={block.url}
                      alt={block.alt || post.title}
                      loading="lazy"
                    />
                    {block.alt && <figcaption>{block.alt}</figcaption>}
                  </figure>
                );
              }

              if (block.type === "text" && typeof block.text === "string") {
                return (
                  <div key={blockIndex}>
                    {block.text.split("\n").map((line, lineIndex) => {
                      const trimmed = line.trim();

                      if (!trimmed) {
                        return (
                          <div
                            key={lineIndex}
                            style={{ height: 14 }}
                          />
                        );
                      }

                      const isNumberedPoint = /^\d+\./.test(trimmed);

                      return (
                        <p
                          key={lineIndex}
                          className={isNumberedPoint ? "point-title" : ""}
                        >
                          {trimmed}
                        </p>
                      );
                    })}
                  </div>
                );
              }

              return null;
            })}
          </div>
        </article>
      </div>
    </div>
  );
}

export default MenyanibiPost;
