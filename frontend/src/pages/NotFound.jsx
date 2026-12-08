import React from 'react';
import { Link } from 'react-router-dom';
import { FaLeaf } from 'react-icons/fa';

const NotFound = () => {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center">
      <FaLeaf className="text-5xl text-green-600 mb-4 opacity-80" />
      <h1 className="text-5xl font-extrabold text-gray-900 mb-2">404</h1>
      <p className="text-lg text-gray-600 mb-6">The page you are looking for could not be found.</p>
      <Link to="/" className="btn-primary px-6 py-2.5">
        Go Home
      </Link>
    </div>
  );
};

export default NotFound;
