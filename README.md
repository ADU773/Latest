# PyTorch Model Serving with FastAPI

This project provides a simple and production-ready template for serving a PyTorch model (`model.pt`) using a FastAPI backend. It includes a structured way to handle image inputs and return model predictions.

## Project Structure

```
.
├── backend/
│   ├── main.py             # FastAPI application, endpoints, and model loading
│   ├── models/
│   │   └── model.pt        # Your trained PyTorch model
│   └── requirements.txt    # Python dependencies
└── README.md
```

## Setup and Installation

### 1. Place Your Model

-   Place your trained PyTorch model file in the `backend/models/` directory.
-   Make sure the file is named `model.pt`.

### 2. Install Dependencies

It is highly recommended to use a virtual environment to manage your dependencies.

```bash
# Navigate to the backend directory
cd backend

# Create a virtual environment
python -m venv venv
source venv/bin/activate  # On Windows, use `venv\Scripts\activate`

# Install the required packages
pip install -r requirements.txt
```

## Running the Application

Once the setup is complete, you can run the FastAPI server using Uvicorn.

```bash
# From the `backend` directory
uvicorn main:app --reload
```

The server will start and be available at `http://127.0.0.1:8000`. The `--reload` flag enables hot-reloading, which is useful for development.

## API Endpoints

The application exposes the following endpoint for inference.

### `/predict`

-   **Method**: `POST`
-   **Description**: Accepts an image file and returns the model's prediction.
-   **Content-Type**: `multipart/form-data`
-   **Form Data**:
    -   `file`: The image file to be processed.

#### Example Request (using `curl`)

```bash
curl -X POST "http://127.0.0.1:8000/predict" \
     -H "accept: application/json" \
     -H "Content-Type: multipart/form-data" \
     -F "file=@/path/to/your/image.jpg"
```

Replace `/path/to/your/image.jpg` with the actual path to your image file.

#### Example Response

The response will be a JSON object containing the model's prediction. The exact structure will depend on the output of your model.

```json
{
  "prediction": [
    0.1,
    0.5,
    0.4
  ]
}
```

## Deployment

For production, it's recommended to run the application using a production-grade server like Gunicorn with Uvicorn workers.

```bash
# From the `backend` directory
gunicorn -w 4 -k uvicorn.workers.UvicornWorker main:app
```

This command starts 4 worker processes, providing a more robust and performant setup for handling concurrent requests. You can deploy this application on any platform that supports Python, such as Heroku, AWS, or Google Cloud.
