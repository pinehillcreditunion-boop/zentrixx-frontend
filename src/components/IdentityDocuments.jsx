
import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  MODIFY_USER,
  profilePhoto,
  registeration,
} from "../store/action/userAppStorage";
import ReactS3 from "react-s3";
import styles from "./IdentityDocuments.module.css";

window.Buffer = window.Buffer || require("buffer").Buffer;

const imageMimeType = /image\/(png|jpg|jpeg)/i;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function IdentityDocuments() {
  const dispatch = useDispatch();

  // Refs allow the native file inputs to be cleared after a failed upload.
  const identityInputRef = useRef(null);
  const profileInputRef = useRef(null);

  const user = useSelector((state) => state.userAuth.user);

  // Selected image files
  const [identityFile, setIdentityFile] = useState(null);
  const [profileFile, setProfileFile] = useState(null);

  // Image preview Data URLs
  const [identityPhotoDataURL, setIdentityPhotoDataURL] = useState(null);
  const [profilePhotoDataURL, setProfilePhotoDataURL] = useState(null);

  // Upload loading states
  const [identityLoading, setIdentityLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [activeUpload, setActiveUpload] = useState("");

  // Error and success messages
  const [identityError, setIdentityError] = useState("");
  const [profileError, setProfileError] = useState("");
  const [identitySuccess, setIdentitySuccess] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");

  // Check uploaded documents
  const identityDone = Boolean(user?.passportUrl);
  const profileDone = Boolean(user?.profilePhotoUrl);
  const complete = identityDone && profileDone;

  // Identity image preview using the original FileReader logic
  useEffect(() => {
    let fileReader;
    let isCancel = false;

    if (identityFile) {
      fileReader = new FileReader();

      fileReader.onload = (e) => {
        const { result } = e.target;

        if (result && !isCancel) {
          setIdentityPhotoDataURL(result);
        }
      };

      fileReader.onerror = () => {
        if (!isCancel) {
          setIdentityError(
            "The selected identity image could not be read. Please select it again."
          );
        }
      };

      fileReader.readAsDataURL(identityFile);
    } else {
      setIdentityPhotoDataURL(null);
    }

    return () => {
      isCancel = true;

      if (fileReader && fileReader.readyState === 1) {
        fileReader.abort();
      }
    };
  }, [identityFile]);

  // Profile image preview using the original FileReader logic
  useEffect(() => {
    let fileReader;
    let isCancel = false;

    if (profileFile) {
      fileReader = new FileReader();

      fileReader.onload = (e) => {
        const { result } = e.target;

        if (result && !isCancel) {
          setProfilePhotoDataURL(result);
        }
      };

      fileReader.onerror = () => {
        if (!isCancel) {
          setProfileError(
            "The selected profile image could not be read. Please select it again."
          );
        }
      };

      fileReader.readAsDataURL(profileFile);
    } else {
      setProfilePhotoDataURL(null);
    }

    return () => {
      isCancel = true;

      if (fileReader && fileReader.readyState === 1) {
        fileReader.abort();
      }
    };
  }, [profileFile]);

  // Validate image using the exact MIME-type pattern from the reference file
  const validateFile = (file) => {
    if (!file) {
      return "Please select an image before uploading.";
    }

    if (!file.type.match(imageMimeType)) {
      return "Image mime type is not valid. Please select a JPG, JPEG or PNG image.";
    }

    if (file.size > MAX_FILE_SIZE) {
      return "Image is too large. Please select an image of 5 MB or less.";
    }

    if (file.size === 0) {
      return "The selected image is empty. Please choose another image.";
    }

    return "";
  };

  // Image selection logic
  const handleFile = (event, type) => {
    const file = event.target.files[0];

    if (!file) {
      return;
    }

    const validationError = validateFile(file);

    if (validationError) {
      if (type === "identity") {
        setIdentityError(validationError);
        setIdentitySuccess("");
      } else {
        setProfileError(validationError);
        setProfileSuccess("");
      }

      event.target.value = "";
      return;
    }

    if (type === "identity") {
      setIdentityError("");
      setIdentitySuccess("");
      setIdentityFile(file);
    } else {
      setProfileError("");
      setProfileSuccess("");
      setProfileFile(file);
    }
  };

  // Direct image upload to Amazon S3 using the original ReactS3 pattern
  const uploadToStorage = async (photo) => {
    if (!photo) {
      throw new Error("No image selected. Please choose an image first.");
    }

    const config = {
      dirName: process.env.REACT_APP_AWS_DIR_NAME,
      bucketName: process.env.REACT_APP_AWS_BUCKET_NAME,
      region: process.env.REACT_APP_AWS_REGION,
      accessKeyId: process.env.REACT_APP_AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.REACT_APP_AWS_SECRET_ACCESS_KEY,
    };

    if (
      !config.bucketName ||
      !config.region ||
      !config.accessKeyId ||
      !config.secretAccessKey
    ) {
      throw new Error(
        "Amazon S3 configuration is incomplete. Please check your AWS environment variables."
      );
    }

    let response;

    try {
      response = await ReactS3.uploadFile(photo, config);
    } catch (error) {
      console.error("S3 image upload error:", error);

      if (!navigator.onLine) {
        throw new Error(
          "Your internet connection is offline. Please reconnect and try again."
        );
      }

      const errorMessage = error?.message || "";

      if (/network|failed to fetch|connection|timeout/i.test(errorMessage)) {
        throw new Error(
          "Network connection interrupted during image upload. Please check your internet connection and try again."
        );
      }

      if (/accessdenied|access denied|unauthorized|forbidden/i.test(errorMessage)) {
        throw new Error(
          "Amazon S3 denied permission to upload this image. Please check your AWS bucket permissions."
        );
      }

      if (/cors/i.test(errorMessage)) {
        throw new Error(
          "Amazon S3 blocked the upload because of a CORS error. Please check your S3 bucket CORS configuration."
        );
      }

      throw new Error(
        `Image upload to Amazon S3 failed: ${
          errorMessage || "Unknown upload error. Please try again."
        }`
      );
    }

    // Verify the S3 upload response, following the original reference pattern
    if (response?.result?.status !== 204) {
      throw new Error(
        `Failed to upload image to S3. ${
          response?.result?.status
            ? `Amazon S3 returned status ${response.result.status}.`
            : "No successful upload response was received."
        }`
      );
    }

    if (!response.location) {
      throw new Error(
        "Amazon S3 reported a successful upload but did not return the image URL."
      );
    }

    return response.location;
  };

  // Update user in Redux and localStorage
  const updateStoredUser = (updatedUser) => {
    localStorage.setItem("user", JSON.stringify(updatedUser));

    dispatch({
      type: MODIFY_USER,
      payload: {
        user: updatedUser,
      },
    });
  };

  // Clear the selected file and native input after a failed upload.
  // The preview effects above also clear their Data URLs when file state becomes null.
  const resetSelectedImage = (type) => {
    if (type === "identity") {
      setIdentityFile(null);
      if (identityInputRef.current) {
        identityInputRef.current.value = "";
      }
    } else {
      setProfileFile(null);
      if (profileInputRef.current) {
        profileInputRef.current.value = "";
      }
    }
  };

  // Identity document upload - one image at a time
  const submitIdentity = async (event) => {
    event.preventDefault();

    setIdentityError("");
    setIdentitySuccess("");

    const validationError = validateFile(identityFile);

    if (validationError) {
      setIdentityError(validationError);
      return;
    }

    setIdentityLoading(true);
    setActiveUpload("identity");

    try {
      // Upload selected identity image to Amazon S3
      const passportUrl = await uploadToStorage(identityFile);

      // Original backend request preserved
      const result = await dispatch(
        registeration({
          passportUrl,
        })
      );

      if (!result?.bool) {
        throw new Error(
          result?.message ||
            "Your identity image was uploaded to S3, but its URL could not be saved to your account."
        );
      }

      updateStoredUser({
        ...user,
        passportUrl,
        infoVerified: true,
      });

      setIdentityFile(null);

      setIdentitySuccess(
        "Your identity document has been uploaded successfully and saved to your account."
      );
    } catch (error) {
      console.error("Identity image upload failed:", error);

      // Do not leave a failed selection or preview on the form.
      resetSelectedImage("identity");
      setIdentityError(
        `${error?.message || "Identity image upload failed."} Please select the image again and retry.`
      );
    } finally {
      setIdentityLoading(false);
      setActiveUpload("");
    }
  };

  // Profile image upload - one image at a time
  const submitProfile = async (event) => {
    event.preventDefault();

    setProfileError("");
    setProfileSuccess("");

    const validationError = validateFile(profileFile);

    if (validationError) {
      setProfileError(validationError);
      return;
    }

    setProfileLoading(true);
    setActiveUpload("profile");

    try {
      // Upload selected profile image to Amazon S3
      const profilePhotoUrl = await uploadToStorage(profileFile);

      // Original backend request preserved
      const result = await dispatch(
        profilePhoto({
          profilePhotoUrl,
        })
      );

      if (!result?.bool) {
        throw new Error(
          result?.message ||
            "Your profile image was uploaded to S3, but its URL could not be saved to your account."
        );
      }

      updateStoredUser({
        ...user,
        profilePhotoUrl,
        photoVerified: true,
      });

      setProfileFile(null);

      setProfileSuccess(
        "Your profile photo has been uploaded successfully and saved to your account."
      );
    } catch (error) {
      console.error("Profile image upload failed:", error);

      // Do not leave a failed selection or preview on the form.
      resetSelectedImage("profile");
      setProfileError(
        `${error?.message || "Profile image upload failed."} Please select the image again and retry.`
      );
    } finally {
      setProfileLoading(false);
      setActiveUpload("");
    }
  };

  if (!user || complete) return null;

  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>ACCOUNT SETUP</span>
          <h3>Complete your identity profile</h3>
          <p>
            Upload each photo separately. Each submission is sent to Amazon
            S3 and saved to your account independently.
          </p>
        </div>

        <div className={styles.status}>
          <span /> Documents pending
        </div>
      </div>

      <div className={styles.uploadGrid}>
        {/* Identity document */}
        <form className={styles.uploadTile} onSubmit={submitIdentity}>
          <div className={styles.tileTop}>
            <span className={styles.tileIcon}>▤</span>

            <span className={identityDone ? styles.done : styles.pending}>
              {identityDone ? "Uploaded" : "Required"}
            </span>
          </div>

          <h4>Government-issued ID</h4>

          <p>
            Upload a clear photo of your passport, national ID or driver's
            licence.
          </p>

          <div className={styles.preview}>
            {identityPhotoDataURL ? (
              <img
                src={identityPhotoDataURL}
                alt="Selected identity document preview"
              />
            ) : identityDone ? (
              <img
                src={user.passportUrl}
                alt="Uploaded identity document"
              />
            ) : (
              <span className={styles.placeholder}>ID PHOTO</span>
            )}
          </div>

          {!identityDone && (
            <>
              <label className={styles.fileButton}>
                Choose ID photo

                <input
                  ref={identityInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) => handleFile(event, "identity")}
                  disabled={Boolean(activeUpload)}
                />
              </label>

              <div className={styles.footer}>
                <p>JPG, JPEG or PNG · Maximum 5 MB</p>

                <button
                  type="submit"
                  disabled={Boolean(activeUpload) || !identityFile}
                >
                  {identityLoading
                    ? "Uploading ID..."
                    : "Upload ID photo"}
                </button>
              </div>
            </>
          )}

          {identityError && (
            <div className={styles.error} role="alert">
              {identityError}
            </div>
          )}

          {identitySuccess && (
            <div className={styles.success} role="status">
              {identitySuccess}
            </div>
          )}
        </form>

        {/* Profile photo */}
        <form className={styles.uploadTile} onSubmit={submitProfile}>
          <div className={styles.tileTop}>
            <span className={styles.tileIcon}>◉</span>

            <span className={profileDone ? styles.done : styles.pending}>
              {profileDone ? "Uploaded" : "Required"}
            </span>
          </div>

          <h4>Profile photo</h4>

          <p>
            Choose a recent, clear photo of yourself. Your face should be
            easy to see.
          </p>

          <div className={`${styles.preview} ${styles.profilePreview}`}>
            {profilePhotoDataURL ? (
              <img
                src={profilePhotoDataURL}
                alt="Selected profile photo preview"
              />
            ) : profileDone ? (
              <img
                src={user.profilePhotoUrl}
                alt="Uploaded profile photo"
              />
            ) : (
              <span className={styles.placeholder}>YOUR PHOTO</span>
            )}
          </div>

          {!profileDone && (
            <>
              <label className={styles.fileButton}>
                Choose profile photo

                <input
                  ref={profileInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(event) => handleFile(event, "profile")}
                  disabled={Boolean(activeUpload)}
                />
              </label>

              <div className={styles.footer}>
                <p>JPG, JPEG or PNG · Maximum 5 MB</p>

                <button
                  type="submit"
                  disabled={Boolean(activeUpload) || !profileFile}
                >
                  {profileLoading
                    ? "Uploading photo..."
                    : "Upload profile photo"}
                </button>
              </div>
            </>
          )}

          {profileError && (
            <div className={styles.error} role="alert">
              {profileError}
            </div>
          )}

          {profileSuccess && (
            <div className={styles.success} role="status">
              {profileSuccess}
            </div>
          )}
        </form>
      </div>
    </section>
  );
}

export default IdentityDocuments;

