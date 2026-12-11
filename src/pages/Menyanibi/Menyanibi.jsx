

import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiArrowLeft,
  FiHeart,
  FiMessageCircle,
  FiEye,
} from "react-icons/fi";
import umurangaLogo from "../../assets/umuranga.logo/UMURANGA.COM.png";
import { supabase } from "../../lib/supabase";
import "./Menyanibi.css";
import AdsterraBanner from "../../components/AdsterraBanner";


import {
  MenyanibiNativeAd,
  Menyanibi728Ad,
  MenyanibiSmartlink,
} from "../../components/MenyanibiAds";

// Fallback articles in case the database cannot be reached.
const fallbackPosts = [
  {
    id: "1",
    title: "Dore ibimenyetso 10 bikwereka ko umukobwa akwiyumvamo",
    category: "Crush",
    likes: "1.8k",
    comments: "47",
    views: "12.4k",
    preview: "Yumva mwahorana, ashimishwa no kuganira nawe, akwereka inshuti ze...",
    image: "https://media.umuhuza.online/menyanibi/post1.jpg",
  },
  {
    id: "2",
    title: "Dore Ibintu 5 bikwereka ko uwo wita umukunzi atanagutekereza",
    category: "Warning",
    likes: "1.3k",
    comments: "38",
    views: "9.7k",
    preview: "Ntaguha umwanya, akugereranya n’abandi, ntiyifuza kuganira ku hazaza...",
    image: "https://media.umuhuza.online/menyanibi/post2.jpg",
  },
  {
    id: "3",
    title: "IBINTU 5 BIKWEREKA KO UMUHUNGU MUKUNDANA ATAGUTENDEKA KANDI ATAKURYARYA",
    category: "Love",
    likes: "2.4k",
    comments: "61",
    views: "15.2k",
    preview: "Akwereka inshuti n’abavandimwe be, akubonamo umuntu udasimburwa...",
    image: "https://media.umuhuza.online/menyanibi/post3.jpg",
  },
  {
    id: "4",
    title: "IBIMENYETSO BIKWEREKA KO UMUKUNZI WAWE ADAFITE IGITEKEREZO CYO KUBA YABANA NAWE",
    category: "Warning",
    likes: "3.1k",
    comments: "89",
    views: "18.6k",
    preview: "Amagambo ye ntahuza n’ibikorwa bye, aba hafi yawe iyo bimufitiye inyungu gusa...",
    image: "https://media.umuhuza.online/menyanibi/post4.jpg",
  },
  {
    id: "5",
    title: "INGARUKA 5 ZO KURYAMANA N’UMUSORE MUKUNDANA MUTARASHINGA URUGO",
    category: "Warning",
    likes: "3.8k",
    comments: "112",
    views: "22.1k",
    preview: "Umusore mwaryamanye ashobora kutagukumbura nka mbere...",
    image: "https://media.umuhuza.online/menyanibi/post5.jpg",
  },
  {
    id: "6",
    title: "IBINTU 10 BIZAKWEREKA KO UMUKOBWA AGUKUNDA ARIKO YABUZE UKO ABIKUBWIRA",
    category: "Crush",
    likes: "2.7k",
    comments: "73",
    views: "14.8k",
    preview: "Inseko, akunda kukureba cyane, ibimenyetso by’umubiri...",
    image: "https://media.umuhuza.online/menyanibi/post6.jpg",
  },
  {
    id: "7",
    title: "IBIMENYETSO 6 BIKWEREKA KO UMUKOBWA MUKUNDANA ASHISHIKAJWE N’AMAFARANGA YAWE KURUTA URUKUNDO",
    category: "Warning",
    likes: "3.5k",
    comments: "95",
    views: "19.3k",
    preview: "Ntajya agushishikariza kwizigamira, gutumiza nta rutangira...",
    image: "https://media.umuhuza.online/menyanibi/post7.jpg",
  },
  {
    id: "8",
    title: "AMAGAMBO MEZA 10 WABWIRA UMUKUNZI WAWE MBERE YO KUJYA KURYAMA",
    category: "Love",
    likes: "2.1k",
    comments: "54",
    views: "11.5k",
    preview: "Nta wundi muntu nifuza kuba ndi kumwe na we...",
    image: "https://media.umuhuza.online/menyanibi/post8.jpg",
  },
  {
    id: "9",
    title: "AMAGAMBO 15 MEZA WABWIRA UMUKOBWA UKUNDA",
    category: "Love",
    likes: "2.9k",
    comments: "68",
    views: "16.4k",
    preview: "Kuba uri mu buzima bwanjye byanyeretse ko urukundo rw’ukuri rubaho...",
    image: "https://media.umuhuza.online/menyanibi/post9.jpg",
  },
];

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

function mapDatabasePost(row) {
  return {
    id: row.legacy_id || row.slug,
    slug: row.slug,
    title: row.title,
    category: row.category,
    preview: row.preview,
    image: row.cover_image_url,
    likes: formatCount(row.likes_count),
    comments: formatCount(row.comments_count),
    views: formatCount(row.views_count),
  };
}

function Menyanibi() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState(fallbackPosts);


  const [isDesktop, setIsDesktop] = useState(
  () => window.matchMedia("(min-width: 768px)").matches
);

useEffect(() => {
  const media = window.matchMedia("(min-width: 768px)");

  const updateDevice = () => setIsDesktop(media.matches);

  media.addEventListener("change", updateDevice);

  return () => media.removeEventListener("change", updateDevice);
}, []);



  useEffect(() => {
    let isMounted = true;

    async function loadPosts() {
      const { data, error } = await supabase
        .from("menyanibi_posts")
        .select(
          "legacy_id, slug, title, category, preview, cover_image_url, likes_count, comments_count, views_count"
        )
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Unable to load Menyanibi articles:", error);
        return;
      }

      if (isMounted && data) {
        setPosts(data.map(mapDatabasePost));
      }
    }

    loadPosts();

    return () => {
      isMounted = false;
    };
  }, []);

  // Shuffle articles whenever the list is loaded or updated.
  const shuffledPosts = useMemo(() => {
    return [...posts].sort(() => Math.random() - 0.5);
  }, [posts]);

  return (
    <div className="menyanibi-page">
      {/* Header */}
      <div className="menyanibi-header">
        <button className="back-btn" onClick={() => navigate("/member-home")}>
          <FiArrowLeft /> Back
        </button>

        <div className="menyanibi-logo">
          <img src={umurangaLogo} alt="UMUHUZA" style={{ height: 36 }} />
        </div>
      </div>

      {/* Intro */}
      <div className="menyanibi-intro">
        <h1>Menyanibi</h1>
        <p>Inama z’urukundo n’ibimenyetso by’ukuri</p>
      </div>



     <div className="menyanibi-top-ad">
  {isDesktop ? (
    <Menyanibi728Ad />
  ) : (
    <AdsterraBanner size="320x50" />
  )}
</div>





      {/* Published Articles */}

<div className="menyanibi-list">
  {shuffledPosts.map((post, index) => (
    <React.Fragment key={post.slug || post.id}>
      <div className="menyanibi-card">
        <div className="post-cover">
          <img src={post.image} alt={post.title} />
        </div>

        <div className="menyanibi-card-body">
          <div className="menyanibi-card-top">
            <span className={`post-tag ${post.category.toLowerCase()}`}>
              {post.category}
            </span>
          </div>

          <h3 className="post-title-green">{post.title}</h3>
          <p>{post.preview}</p>

          <div className="menyanibi-card-stats">
            <span><FiHeart /> {post.likes}</span>
            <span><FiMessageCircle /> {post.comments}</span>
            <span><FiEye /> {post.views}</span>
          </div>

          <button
            className="read-more-btn"
            onClick={() => navigate(`/menyanibi/${post.id}`)}
          >
            Soma byinshi
          </button>
        </div>
      </div>



{(index + 1) % 3 === 0 && (index + 1) !== 9 && (
  <MenyanibiNativeAd />
)}

      {(index + 1) === 6 && (
        <MenyanibiSmartlink />
      )}
    </React.Fragment>
  ))}
</div>




    </div>
  );
}

export default Menyanibi;