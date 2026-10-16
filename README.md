# StudyNook Server

StudyNook Server is the Express API for the StudyNook room booking app. It provides room listings, search and filtering, booking operations, and a small JWT cookie endpoint. Data is stored in MongoDB.

The frontend lives in the sibling `../studynook-client` directory.

## Features

- List rooms, show the latest six, and retrieve a room by ID
- Search rooms by name and filter by amenity or maximum hourly rate
- Create, edit, and delete room listings
- Create, look up, and cancel bookings
- Issue and clear an HTTP-only JWT cookie
- Allow credentialed requests from the configured StudyNook client origins

## Tech stack

- Node.js and Express 5
- MongoDB Node.js driver
- `jsonwebtoken` and `cookie-parser` for the JWT cookie flow
- `cors` and `dotenv`

## Requirements

- Node.js and npm
- A MongoDB instance and connection string
- The StudyNook client if you want to use the complete application

## Local setup

Install dependencies from this directory:

```bash
npm install
```

Create a `.env` file in `studynook-server`:

```env
MONGO_URL=mongodb+srv://<username>:<password>@<cluster>/<database>?retryWrites=true&w=majority
JWT_SECRET=<a-long-random-secret>
PORT=5000
```

`MONGO_URL` is required. The server selects the `studynook` database and creates/uses the `rooms` and `bookings` collections. `PORT` defaults to `5000`. Set a strong `JWT_SECRET`; the source currently has a development fallback if this variable is omitted.

Start the API:

```bash
node index.js
```

The root endpoint is a simple health check: [http://localhost:5000](http://localhost:5000). Keep this process running while using the client. Set the client's `NEXT_PUBLIC_API_URL` to this server's base URL.

## API

All endpoints are at the server root. Routes marked **Protected** use the `verifyToken` middleware.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Health check |
| `POST` | `/jwt` | Public | Accepts `{ "userId": "..." }` and sets a JWT cookie |
| `POST` | `/logout` | Public | Clears the JWT cookie |
| `GET` | `/rooms/latest` | Public | Return the six most recently inserted rooms |
| `GET` | `/rooms` | Public | Return rooms; optional `search`, `amenity`, and `maxRate` query parameters |
| `GET` | `/rooms/:id` | Public | Get one room by MongoDB ID |
| `POST` | `/rooms` | Protected | Create a room listing |
| `PATCH` | `/rooms/:id` | Protected | Update room fields |
| `PUT` | `/rooms/:id` | Protected | Update room fields (alternate method) |
| `DELETE` | `/rooms/:id` | Protected | Delete a room listing |
| `GET` | `/booking/:id` | Protected | Find bookings by matching user ID, user email, or email |
| `GET` | `/booking` | Protected | Find bookings using `email` and/or `userId` query parameters |
| `POST` | `/booking` | Protected | Create a booking |
| `DELETE` | `/booking/:id` | Protected | Cancel a booking by MongoDB ID |

Example room search:

```text
GET /rooms?search=quiet&amenity=Wi-Fi&maxRate=10
```

Protected endpoints accept identity via `x-user-id` and `x-user-email` headers (as used by the client), or the server's `token` cookie. The middleware also recognizes a bearer authorization header. The `/jwt` cookie lasts seven days; cookie `secure` and `sameSite` settings change when `NODE_ENV=production`.

## CORS

The API currently allows credentialed requests from:

- `http://localhost:3000`
- `https://studynook-client-jet.vercel.app`

If the frontend uses another origin, add it to the CORS `origin` list in `index.js`. Requests may include `Content-Type`, `Authorization`, `x-user-email`, and `x-user-id` headers.

## Scripts

The `package.json` currently defines a placeholder `npm test` script that exits with an error because tests have not been configured. Start the server with `node index.js`.
